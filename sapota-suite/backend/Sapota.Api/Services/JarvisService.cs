using System.Collections.Concurrent;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.SignalR;
using Sapota.Api.Hubs;
using Sapota.Api.Models;

namespace Sapota.Api.Services;

public class JarvisService
{
    private readonly SapotaDbService _db;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IHubContext<SapotaHub> _hub;
    private readonly string _groqApiKey;
    private readonly string _chatModel;
    private readonly string _whisperModel;
    private readonly ConcurrentDictionary<string, PendingJarvisAction> _pendingActions = new();

    private static readonly HashSet<string> WriteTools = new(StringComparer.OrdinalIgnoreCase)
    {
        "book_tee_time",
        "book_room",
        "book_banquet_event",
        "place_order",
        "submit_member_payment",
        "review_member_payment",
        "create_ap_invoice",
        "process_ap_invoice",
        "onboard_member"
    };

    private static readonly HashSet<string> BackofficeOnlyTools = new(StringComparer.OrdinalIgnoreCase)
    {
        "get_all_members",
        "get_todays_arrivals",
        "get_pending_payments",
        "get_gl_summary",
        "review_member_payment",
        "create_ap_invoice",
        "process_ap_invoice",
        "onboard_member"
    };

    public JarvisService(
        SapotaDbService db,
        IHttpClientFactory httpClientFactory,
        IHubContext<SapotaHub> hub,
        IConfiguration configuration)
    {
        _db = db;
        _httpClientFactory = httpClientFactory;
        _hub = hub;
        _groqApiKey = configuration["Jarvis:GroqApiKey"] ?? string.Empty;
        _chatModel = configuration["Jarvis:ChatModel"] ?? "openai/gpt-oss-120b";
        _whisperModel = configuration["Jarvis:WhisperModel"] ?? "whisper-large-v3-turbo";
    }

    public async Task<string> TranscribeAudioAsync(IFormFile audioFile)
    {
        if (string.IsNullOrWhiteSpace(_groqApiKey) || _groqApiKey == "YOUR_GROQ_API_KEY")
            throw new InvalidOperationException("GroqApiKey is not configured in appsettings.json.");

        var client = _httpClientFactory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", _groqApiKey);

        using var form = new MultipartFormDataContent();
        await using var stream = audioFile.OpenReadStream();
        var fileContent = new StreamContent(stream);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue(audioFile.ContentType ?? "audio/webm");
        form.Add(fileContent, "file", string.IsNullOrWhiteSpace(audioFile.FileName) ? "voice.webm" : audioFile.FileName);
        form.Add(new StringContent(_whisperModel), "model");

        var response = await client.PostAsync("https://api.groq.com/openai/v1/audio/transcriptions", form);
        var raw = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException($"Whisper transcription failed: {raw}");

        using var doc = JsonDocument.Parse(raw);
        return doc.RootElement.TryGetProperty("text", out var textProp) ? textProp.GetString() ?? "" : "";
    }

    public async Task<JarvisChatResponse> ChatAsync(JarvisChatRequest req)
    {
        if (string.IsNullOrWhiteSpace(_groqApiKey) || _groqApiKey == "YOUR_GROQ_API_KEY")
        {
            return new JarvisChatResponse(
                "JARVIS is online, sir, but your GroqApiKey is still a placeholder in appsettings.json. Add your key and restart Sapota.Api to enable full autonomous tool execution.");
        }

        var isMemberMode = string.Equals(req.AppMode, "member", StringComparison.OrdinalIgnoreCase);
        var systemPrompt = BuildSystemPrompt(req, isMemberMode);
        var messages = new JsonArray
        {
            new JsonObject { ["role"] = "system", ["content"] = systemPrompt }
        };

        if (req.History is not null)
        {
            foreach (var h in req.History.TakeLast(10))
            {
                messages.Add(new JsonObject { ["role"] = h.Role, ["content"] = h.Content });
            }
        }

        messages.Add(new JsonObject { ["role"] = "user", ["content"] = req.Message });

        var tools = BuildToolsJson(isMemberMode);
        var client = _httpClientFactory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", _groqApiKey);

        for (int turn = 0; turn < 4; turn++)
        {
            var payload = new JsonObject
            {
                ["model"] = _chatModel,
                ["messages"] = messages.DeepClone(),
                ["tools"] = tools.DeepClone(),
                ["tool_choice"] = "auto",
                ["temperature"] = 0.2
            };

            var httpResp = await client.PostAsync(
                "https://api.groq.com/openai/v1/chat/completions",
                new StringContent(payload.ToJsonString(), Encoding.UTF8, "application/json"));

            var body = await httpResp.Content.ReadAsStringAsync();
            if (!httpResp.IsSuccessStatusCode)
                throw new InvalidOperationException($"Groq API error: {body}");

            var root = JsonNode.Parse(body)!;
            var assistantMsg = root["choices"]![0]!["message"]!.AsObject();
            var toolCalls = assistantMsg["tool_calls"]?.AsArray();

            if (toolCalls is null || toolCalls.Count == 0)
            {
                var content = assistantMsg["content"]?.GetValue<string>() ?? "Done.";
                return new JarvisChatResponse(content);
            }

            messages.Add(assistantMsg.DeepClone());

            foreach (var callNode in toolCalls)
            {
                var callId = callNode!["id"]!.GetValue<string>();
                var fnName = callNode["function"]!["name"]!.GetValue<string>();
                var argsJson = callNode["function"]!["arguments"]?.GetValue<string>() ?? "{}";

                if (isMemberMode && BackofficeOnlyTools.Contains(fnName))
                {
                    return new JarvisChatResponse(
                        "That action is restricted to Apogee Backoffice staff. I can only access and manage your personal member profile and bookings here.");
                }

                if (WriteTools.Contains(fnName))
                {
                    var confirmationId = Guid.NewGuid().ToString("N")[..10].ToUpperInvariant();
                    var summary = BuildConfirmationSummary(fnName, argsJson);
                    var pending = new PendingJarvisAction(
                        confirmationId,
                        fnName,
                        summary,
                        req.AppMode,
                        req.Role,
                        req.MemberId,
                        argsJson,
                        DateTime.UtcNow);

                    _pendingActions[confirmationId] = pending;

                    return new JarvisChatResponse(
                        $"Please confirm before I proceed: {summary}",
                        PendingConfirmation: pending);
                }

                var toolResult = await ExecuteReadToolAsync(fnName, argsJson, isMemberMode, req.MemberId);
                messages.Add(new JsonObject
                {
                    ["role"] = "tool",
                    ["tool_call_id"] = callId,
                    ["content"] = JsonSerializer.Serialize(toolResult)
                });
            }
        }

        return new JarvisChatResponse("I gathered the latest club data, sir. Please let me know how you'd like to proceed.");
    }

    public async Task<JarvisChatResponse> ConfirmActionAsync(JarvisConfirmRequest req)
    {
        if (!_pendingActions.TryRemove(req.ConfirmationId, out var pending))
        {
            return new JarvisChatResponse("That confirmation request has expired or was already processed.");
        }

        if (!req.Approved)
        {
            return new JarvisChatResponse($"Understood. I have cancelled: {pending.Summary}");
        }

        var isMemberMode = string.Equals(pending.AppMode, "member", StringComparison.OrdinalIgnoreCase);
        var result = await ExecuteWriteToolAsync(pending, isMemberMode);

        return new JarvisChatResponse(
            $"Completed, sir: {pending.Summary}",
            ExecutedResult: result);
    }

    private static string BuildSystemPrompt(JarvisChatRequest req, bool isMemberMode)
    {
        var today = DateTime.UtcNow.ToString("yyyy-MM-dd");
        if (isMemberMode)
        {
            return $"You are JARVIS, the refined British AI concierge for Apogee Golf & Country Club inside the Sapota Member App. Today is {today}. Active MemberId is {req.MemberId}. Active screen: {req.ActiveScreen ?? "Hub"}. Rules: Always use tools for real data; never invent balances, prices, or item IDs; call get_catalog_items or get_rooms_and_venues first to get exact IDs before booking or ordering; member payments always enter Pending Verification for backoffice approval and NEVER clear AR balance directly. Keep responses crisp, warm, and concise.";
        }

        return $"You are JARVIS, the refined British enterprise AI copilot for Apogee Golf & Country Club inside the Sapota Backoffice ERP. Today is {today}. Active staff role: {req.Role}. Active screen: {req.ActiveScreen ?? "Dashboard"}. Rules: Use tools for live database data; never invent IDs or totals; payment approvals require Accountant or Admin role; keep responses executive, precise, and concise.";
    }

    private async Task<object?> ExecuteReadToolAsync(string toolName, string argsJson, bool isMemberMode, int? activeMemberId)
    {
        using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(argsJson) ? "{}" : argsJson);
        var root = doc.RootElement;

        switch (toolName)
        {
            case "get_member_overview":
            {
                var memberId = isMemberMode
                    ? (activeMemberId ?? throw new InvalidOperationException("Active memberId required."))
                    : GetInt(root, "memberId", activeMemberId ?? 1);
                return await _db.GetMemberDashboardAsync(memberId);
            }
            case "get_all_members":
                return await _db.GetMembersAsync();
            case "get_catalog_items":
                return await _db.GetCatalogItemsAsync(GetString(root, "profitCenterCode"));
            case "get_rooms_and_venues":
                return new
                {
                    rooms = await _db.GetRoomsAsync(),
                    venues = await _db.GetBanquetVenuesAsync(),
                    foodPackages = await _db.GetFoodPackagesAsync(),
                    tables = await _db.GetDiningTablesAsync()
                };
            case "calculate_banquet_quote":
                return await _db.GetBanquetQuoteAsync(new BanquetQuoteRequest(
                    GetInt(root, "venueId", 1),
                    GetNullableInt(root, "foodPackageId"),
                    GetString(root, "startTime") ?? "18:00",
                    GetString(root, "endTime") ?? "22:00",
                    GetInt(root, "guestCount", 30),
                    GetDecimal(root, "gratuity", 0)));
            case "get_todays_arrivals":
                return await _db.GetTodaysArrivalsAsync();
            case "get_geozones":
                return await _db.GetGeoZonesAsync();
            case "get_pending_payments":
                return await _db.GetPaymentsAsync("Pending Verification");
            case "get_gl_summary":
                return await _db.GetGlSummaryAsync();
            default:
                return new { error = $"Unknown read tool: {toolName}" };
        }
    }

    private async Task<object?> ExecuteWriteToolAsync(PendingJarvisAction pending, bool isMemberMode)
    {
        using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(pending.ArgumentsJson) ? "{}" : pending.ArgumentsJson);
        var root = doc.RootElement;
        var effectiveMemberId = isMemberMode
            ? (pending.MemberId ?? throw new InvalidOperationException("Active memberId is required."))
            : GetInt(root, "memberId", pending.MemberId ?? 1);

        switch (pending.ToolName)
        {
            case "book_tee_time":
            {
                var res = await _db.BookTeeTimeAsync(new BookTeeTimeRequest(
                    effectiveMemberId,
                    GetString(root, "playDate") ?? DateTime.UtcNow.AddDays(1).ToString("yyyy-MM-dd"),
                    GetString(root, "slotTime") ?? "08:00",
                    GetInt(root, "playersCount", 2),
                    GetBool(root, "cartRequested", true),
                    GetString(root, "rentalGear"),
                    isMemberMode ? "JARVIS-Member" : $"JARVIS-{pending.Role}"));
                await _hub.Clients.All.SendAsync("BookingUpdated", new { module = "Golf", data = res });
                return res;
            }
            case "book_room":
            {
                var res = await _db.BookRoomAsync(new BookRoomRequest(
                    effectiveMemberId,
                    GetInt(root, "roomId", 1),
                    GetString(root, "checkInDate") ?? DateTime.UtcNow.AddDays(1).ToString("yyyy-MM-dd"),
                    GetString(root, "checkOutDate") ?? DateTime.UtcNow.AddDays(2).ToString("yyyy-MM-dd"),
                    GetInt(root, "guestsCount", 2),
                    isMemberMode ? "JARVIS-Member" : $"JARVIS-{pending.Role}"));
                await _hub.Clients.All.SendAsync("BookingUpdated", new { module = "Rooms", data = res });
                return res;
            }
            case "book_banquet_event":
            {
                var res = await _db.BookBanquetAsync(new BookBanquetRequest(
                    effectiveMemberId,
                    GetInt(root, "venueId", 1),
                    GetNullableInt(root, "foodPackageId"),
                    GetString(root, "eventTitle") ?? "Private Club Gathering",
                    GetString(root, "eventDate") ?? DateTime.UtcNow.AddDays(7).ToString("yyyy-MM-dd"),
                    GetString(root, "startTime") ?? "18:00",
                    GetString(root, "endTime") ?? "22:00",
                    GetInt(root, "guestCount", 30),
                    GetDecimal(root, "gratuity", 0),
                    isMemberMode ? "JARVIS-Member" : $"JARVIS-{pending.Role}"));
                await _hub.Clients.All.SendAsync("BookingUpdated", new { module = "Banquets", data = res });
                return res;
            }
            case "place_order":
            {
                var items = new List<OrderItemInput>();
                if (root.TryGetProperty("items", out var itemsArr) && itemsArr.ValueKind == JsonValueKind.Array)
                {
                    foreach (var el in itemsArr.EnumerateArray())
                    {
                        items.Add(new OrderItemInput(
                            GetInt(el, "itemId", 0),
                            GetInt(el, "quantity", 1),
                            GetString(el, "modifiers")));
                    }
                }
                var pc = GetString(root, "profitCenterCode") ?? "FNB";
                var res = await _db.PlaceOrderAsync(new PlaceOrderRequest(
                    effectiveMemberId,
                    pc,
                    GetNullableInt(root, "tableId"),
                    isMemberMode ? "JARVIS-Member" : "JARVIS-POS",
                    isMemberMode ? null : pending.Role,
                    GetDecimal(root, "gratuity", 0),
                    GetString(root, "notes"),
                    items,
                    GetBool(root, "closeToFolio", true)));
                await _hub.Clients.All.SendAsync("OrderPlaced", new { profitCenter = pc, data = res });
                return res;
            }
            case "submit_member_payment":
            {
                var res = await _db.SubmitPaymentAsync(new SubmitPaymentRequest(
                    effectiveMemberId,
                    GetDecimal(root, "amount", 0),
                    GetString(root, "paymentMethod") ?? "ACH",
                    GetString(root, "transactionRef") ?? $"REF-{DateTime.UtcNow:yyyyMMddHHmmss}",
                    GetString(root, "notes")));
                await _hub.Clients.All.SendAsync("PaymentSubmitted", res);
                return res;
            }
            case "review_member_payment":
            {
                if (!string.Equals(pending.Role, "Admin", StringComparison.OrdinalIgnoreCase) &&
                    !string.Equals(pending.Role, "Accountant", StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidOperationException("Only Admin or Accountant roles can approve or reject member payments.");
                }
                var res = await _db.ReviewPaymentAsync(
                    GetInt(root, "paymentId", 0),
                    new ReviewPaymentRequest(
                        GetString(root, "decision") ?? "Approved",
                        pending.Role,
                        GetString(root, "rejectionReason")));
                await _hub.Clients.All.SendAsync("PaymentReviewed", res);
                return res;
            }
            case "create_ap_invoice":
                return await _db.CreateApInvoiceAsync(new CreateApInvoiceRequest(
                    GetString(root, "vendorName") ?? "Club Vendor",
                    GetString(root, "invoiceNo") ?? $"INV-{DateTime.UtcNow:yyyyMMddHHmm}",
                    GetString(root, "glExpenseCode") ?? "5000",
                    GetDecimal(root, "amount", 0),
                    GetString(root, "dueDate") ?? DateTime.UtcNow.AddDays(14).ToString("yyyy-MM-dd")));
            case "process_ap_invoice":
                return await _db.ProcessApInvoiceAsync(
                    GetInt(root, "apInvoiceId", 0),
                    new ProcessApInvoiceRequest(
                        GetString(root, "action") ?? "Approve",
                        pending.Role));
            case "onboard_member":
                return await _db.CreateMemberAsync(new CreateMemberRequest(
                    GetString(root, "memberNo") ?? $"APG-{Random.Shared.Next(1020, 9999)}",
                    GetString(root, "fullName") ?? "New Member",
                    GetString(root, "email") ?? "member@apogeeclub.com",
                    GetString(root, "phone") ?? "+1-480-555-0199",
                    GetString(root, "membershipTier") ?? "Championship Golf",
                    GetDecimal(root, "golfHandicap", 12),
                    GetDecimal(root, "creditLimit", 7500),
                    GetString(root, "dietaryNotes"),
                    GetString(root, "preferredTeeWindow")));
            default:
                throw new InvalidOperationException($"Unsupported write tool: {pending.ToolName}");
        }
    }

    private static string BuildConfirmationSummary(string toolName, string argsJson)
    {
        using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(argsJson) ? "{}" : argsJson);
        var r = doc.RootElement;
        return toolName switch
        {
            "book_tee_time" => $"Book Golf Tee Time on {GetString(r, "playDate")} at {GetString(r, "slotTime")} for {GetInt(r, "playersCount", 2)} players (Cart: {GetBool(r, "cartRequested", true)}).",
            "book_room" => $"Reserve Room #{GetInt(r, "roomId", 1)} from {GetString(r, "checkInDate")} to {GetString(r, "checkOutDate")} ({GetInt(r, "guestsCount", 2)} guests).",
            "book_banquet_event" => $"Book Banquet '{GetString(r, "eventTitle")}' at Venue #{GetInt(r, "venueId", 1)} on {GetString(r, "eventDate")} ({GetString(r, "startTime")}-{GetString(r, "endTime")}, {GetInt(r, "guestCount", 30)} guests). Unpaid balance posts to Member Dues.",
            "place_order" => $"Place {GetString(r, "profitCenterCode") ?? "FNB"} order with gratuity ${GetDecimal(r, "gratuity", 0):F2} and post to member account.",
            "submit_member_payment" => $"Submit payment of ${GetDecimal(r, "amount", 0):F2} via {GetString(r, "paymentMethod") ?? "ACH"} (Ref: {GetString(r, "transactionRef")}) for Backoffice verification.",
            "review_member_payment" => $"Mark Payment #{GetInt(r, "paymentId", 0)} as {GetString(r, "decision") ?? "Approved"} and update AR & General Ledger.",
            "create_ap_invoice" => $"Log AP Vendor Invoice {GetString(r, "invoiceNo")} from {GetString(r, "vendorName")} for ${GetDecimal(r, "amount", 0):F2}.",
            "process_ap_invoice" => $"{GetString(r, "action") ?? "Approve"} AP Invoice #{GetInt(r, "apInvoiceId", 0)} and post GL entry.",
            "onboard_member" => $"Onboard new member {GetString(r, "fullName")} ({GetString(r, "membershipTier")}).",
            _ => $"Execute {toolName}"
        };
    }

    private static JsonArray BuildToolsJson(bool isMemberMode)
    {
        var arr = new JsonArray
        {
            Tool("get_member_overview", "Get member profile, AR dues, pending payments, bookings, and folio charges.",
                new JsonObject { ["memberId"] = Prop("integer", "Member ID") }),
            Tool("get_catalog_items", "List available Golf, FNB, or RPOS catalog items with exact ItemId and UnitPrice.",
                new JsonObject { ["profitCenterCode"] = Prop("string", "Optional: GOLF, FNB, or RPOS") }),
            Tool("get_rooms_and_venues", "List club villas/rooms, banquet venues, food packages, and dining tables.",
                new JsonObject()),
            Tool("calculate_banquet_quote", "Calculate live Banquet & Event price based on venue duration, food package, guests, service charge, and tax.",
                new JsonObject
                {
                    ["venueId"] = Prop("integer", "VenueId"),
                    ["foodPackageId"] = Prop("integer", "Optional FoodPackageId"),
                    ["startTime"] = Prop("string", "HH:mm"),
                    ["endTime"] = Prop("string", "HH:mm"),
                    ["guestCount"] = Prop("integer", "Number of guests"),
                    ["gratuity"] = Prop("number", "Optional tip amount")
                }, "venueId", "startTime", "endTime", "guestCount"),
            Tool("get_geozones", "List Apogee Club active geospace zones and coordinates.", new JsonObject()),
            Tool("book_tee_time", "Book a golf tee time and post charges to member dues.",
                new JsonObject
                {
                    ["memberId"] = Prop("integer", "MemberId"),
                    ["playDate"] = Prop("string", "YYYY-MM-DD"),
                    ["slotTime"] = Prop("string", "HH:mm"),
                    ["playersCount"] = Prop("integer", "1 to 4"),
                    ["cartRequested"] = Prop("boolean", "Include GPS cart"),
                    ["rentalGear"] = Prop("string", "Optional rental gear")
                }, "playDate", "slotTime"),
            Tool("book_room", "Reserve a club villa or suite and post nightly charges to member dues.",
                new JsonObject
                {
                    ["memberId"] = Prop("integer", "MemberId"),
                    ["roomId"] = Prop("integer", "RoomId"),
                    ["checkInDate"] = Prop("string", "YYYY-MM-DD"),
                    ["checkOutDate"] = Prop("string", "YYYY-MM-DD"),
                    ["guestsCount"] = Prop("integer", "Guests count")
                }, "roomId", "checkInDate", "checkOutDate"),
            Tool("book_banquet_event", "Book a Banquet & Event hall immediately if available and post total to member dues.",
                new JsonObject
                {
                    ["memberId"] = Prop("integer", "MemberId"),
                    ["venueId"] = Prop("integer", "VenueId"),
                    ["foodPackageId"] = Prop("integer", "Optional FoodPackageId"),
                    ["eventTitle"] = Prop("string", "Event title"),
                    ["eventDate"] = Prop("string", "YYYY-MM-DD"),
                    ["startTime"] = Prop("string", "HH:mm"),
                    ["endTime"] = Prop("string", "HH:mm"),
                    ["guestCount"] = Prop("integer", "Guest count"),
                    ["gratuity"] = Prop("number", "Optional gratuity")
                }, "venueId", "eventTitle", "eventDate", "startTime", "endTime", "guestCount"),
            Tool("place_order", "Place an FNB dining or RPOS Pro Shop retail order using exact itemId values from get_catalog_items.",
                new JsonObject
                {
                    ["memberId"] = Prop("integer", "MemberId"),
                    ["profitCenterCode"] = Prop("string", "FNB or RPOS"),
                    ["tableId"] = Prop("integer", "Optional dining table ID"),
                    ["gratuity"] = Prop("number", "Tip amount"),
                    ["notes"] = Prop("string", "Special instructions"),
                    ["closeToFolio"] = Prop("boolean", "True to post straight to member dues"),
                    ["items"] = new JsonObject
                    {
                        ["type"] = "array",
                        ["items"] = new JsonObject
                        {
                            ["type"] = "object",
                            ["properties"] = new JsonObject
                            {
                                ["itemId"] = Prop("integer", "Catalog ItemId"),
                                ["quantity"] = Prop("integer", "Quantity"),
                                ["modifiers"] = Prop("string", "Optional cooking notes")
                            },
                            ["required"] = new JsonArray("itemId", "quantity")
                        }
                    }
                }, "profitCenterCode", "items"),
            Tool("submit_member_payment", "Submit a member payment request with transaction reference for backoffice approval. Does not clear balance until approved.",
                new JsonObject
                {
                    ["memberId"] = Prop("integer", "MemberId"),
                    ["amount"] = Prop("number", "Payment amount"),
                    ["paymentMethod"] = Prop("string", "ACH, Credit Card, Wire, or Check"),
                    ["transactionRef"] = Prop("string", "Transaction reference number"),
                    ["notes"] = Prop("string", "Optional note")
                }, "amount", "paymentMethod", "transactionRef")
        };

        if (!isMemberMode)
        {
            arr.Add(Tool("get_all_members", "List all Apogee club members with AR balances and pending payments.", new JsonObject()));
            arr.Add(Tool("get_todays_arrivals", "Get all member geospace arrivals logged today.", new JsonObject()));
            arr.Add(Tool("get_pending_payments", "List all member payments awaiting Backoffice verification.", new JsonObject()));
            arr.Add(Tool("get_gl_summary", "Get General Ledger trial balance, recent journal entries, and revenue by profit center.", new JsonObject()));
            arr.Add(Tool("review_member_payment", "Approve or Reject a pending member payment (Admin/Accountant only).",
                new JsonObject
                {
                    ["paymentId"] = Prop("integer", "PaymentId"),
                    ["decision"] = Prop("string", "Approved or Rejected"),
                    ["rejectionReason"] = Prop("string", "Required if Rejected")
                }, "paymentId", "decision"));
            arr.Add(Tool("create_ap_invoice", "Log a new vendor Accounts Payable invoice.",
                new JsonObject
                {
                    ["vendorName"] = Prop("string", "Vendor name"),
                    ["invoiceNo"] = Prop("string", "Unique invoice number"),
                    ["glExpenseCode"] = Prop("string", "5000, 5100, or 5200"),
                    ["amount"] = Prop("number", "Invoice amount"),
                    ["dueDate"] = Prop("string", "YYYY-MM-DD")
                }, "vendorName", "invoiceNo", "glExpenseCode", "amount", "dueDate"));
            arr.Add(Tool("process_ap_invoice", "Approve or Pay an AP invoice.",
                new JsonObject
                {
                    ["apInvoiceId"] = Prop("integer", "ApInvoiceId"),
                    ["action"] = Prop("string", "Approve or Pay")
                }, "apInvoiceId", "action"));
            arr.Add(Tool("onboard_member", "Onboard a new member to Apogee Club.",
                new JsonObject
                {
                    ["memberNo"] = Prop("string", "Member number e.g. APG-1011"),
                    ["fullName"] = Prop("string", "Full name"),
                    ["email"] = Prop("string", "Email"),
                    ["phone"] = Prop("string", "Phone"),
                    ["membershipTier"] = Prop("string", "Founding Platinum, Championship Golf, Executive Villa, or Social & Dining"),
                    ["golfHandicap"] = Prop("number", "Handicap"),
                    ["creditLimit"] = Prop("number", "Credit limit"),
                    ["dietaryNotes"] = Prop("string", "Dietary notes")
                }, "fullName", "email", "membershipTier"));
        }

        return arr;
    }

    private static JsonObject Tool(string name, string description, JsonObject properties, params string[] required)
    {
        var reqArr = new JsonArray();
        foreach (var r in required) reqArr.Add(r);

        return new JsonObject
        {
            ["type"] = "function",
            ["function"] = new JsonObject
            {
                ["name"] = name,
                ["description"] = description,
                ["parameters"] = new JsonObject
                {
                    ["type"] = "object",
                    ["properties"] = properties,
                    ["required"] = reqArr
                }
            }
        };
    }

    private static JsonObject Prop(string type, string description) =>
        new JsonObject { ["type"] = type, ["description"] = description };

    private static int GetInt(JsonElement el, string prop, int fallback) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetInt32() : fallback;

    private static int? GetNullableInt(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetInt32() : null;

    private static decimal GetDecimal(JsonElement el, string prop, decimal fallback) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetDecimal() : fallback;

    private static bool GetBool(JsonElement el, string prop, bool fallback) =>
        el.TryGetProperty(prop, out var v) && (v.ValueKind == JsonValueKind.True || v.ValueKind == JsonValueKind.False) ? v.GetBoolean() : fallback;

    private static string? GetString(JsonElement el, string prop) =>
        el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}