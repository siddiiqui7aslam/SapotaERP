using Microsoft.AspNetCore.SignalR;
using Microsoft.Data.SqlClient;
using Sapota.Api.Hubs;
using Sapota.Api.Models;
using Sapota.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSignalR();
builder.Services.AddHttpClient();
builder.Services.AddSingleton<SapotaDbService>();
builder.Services.AddSingleton<JarvisService>();

builder.Services.AddCors(options =>
{
    options.AddPolicy("SapotaCors", policy =>
    {
        policy
            .SetIsOriginAllowed(origin =>
            {
                if (string.IsNullOrWhiteSpace(origin)) return false;
                var host = new Uri(origin).Host;
                return host == "localhost"
                    || host == "127.0.0.1"
                    || host.EndsWith(".trycloudflare.com", StringComparison.OrdinalIgnoreCase);
            })
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});
var app = builder.Build();

app.UseCors("SapotaCors");

app.Use(async (context, next) =>
{
    try
    {
        await next();
    }
    catch (SqlException ex)
    {
        context.Response.StatusCode = 400;
        await context.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
    catch (InvalidOperationException ex)
    {
        context.Response.StatusCode = 400;
        await context.Response.WriteAsJsonAsync(new { error = ex.Message });
    }
});

app.MapGet("/api/health", () => Results.Ok(new { status = "ok", service = "Sapota.Api", club = "Apogee Golf & Country Club" }));

app.MapGet("/api/admin/club", async (SapotaDbService db) => Results.Ok(await db.GetClubProfileAsync()));
app.MapGet("/api/admin/profit-centers", async (SapotaDbService db) => Results.Ok(await db.GetProfitCentersAsync()));
app.MapPut("/api/admin/profit-centers/{id:int}", async (int id, UpdateProfitCenterRequest req, SapotaDbService db) =>
    Results.Ok(await db.UpdateProfitCenterAsync(id, req)));
app.MapGet("/api/admin/staff", async (SapotaDbService db) => Results.Ok(await db.GetStaffUsersAsync()));

app.MapGet("/api/members", async (SapotaDbService db) => Results.Ok(await db.GetMembersAsync()));
app.MapGet("/api/members/{id:int}/dashboard", async (int id, SapotaDbService db) =>
{
    var data = await db.GetMemberDashboardAsync(id);
    return data is null ? Results.NotFound(new { error = "Member not found." }) : Results.Ok(data);
});
app.MapPost("/api/members", async (CreateMemberRequest req, SapotaDbService db) =>
    Results.Ok(await db.CreateMemberAsync(req)));
app.MapPatch("/api/members/{id:int}/status", async (int id, UpdateMemberStatusRequest req, SapotaDbService db) =>
    Results.Ok(await db.UpdateMemberStatusAsync(id, req)));

app.MapGet("/api/bms/calendar", async (SapotaDbService db) => Results.Ok(await db.GetBmsCalendarAsync()));

app.MapGet("/api/golf/tee-times", async (string? playDate, SapotaDbService db) =>
    Results.Ok(await db.GetTeeTimesAsync(playDate)));
app.MapPost("/api/golf/tee-times", async (BookTeeTimeRequest req, SapotaDbService db, IHubContext<SapotaHub> hub) =>
{
    var res = await db.BookTeeTimeAsync(req);
    await hub.Clients.All.SendAsync("BookingUpdated", new { module = "Golf", data = res });
    return Results.Ok(res);
});
app.MapPatch("/api/golf/tee-times/{id:int}/status", async (int id, UpdateStatusRequest req, SapotaDbService db) =>
    Results.Ok(await db.UpdateTeeTimeStatusAsync(id, req.Status)));

app.MapGet("/api/rooms", async (SapotaDbService db) => Results.Ok(await db.GetRoomsAsync()));
app.MapGet("/api/rooms/reservations", async (SapotaDbService db) => Results.Ok(await db.GetRoomReservationsAsync()));
app.MapPost("/api/rooms/reservations", async (BookRoomRequest req, SapotaDbService db, IHubContext<SapotaHub> hub) =>
{
    var res = await db.BookRoomAsync(req);
    await hub.Clients.All.SendAsync("BookingUpdated", new { module = "Rooms", data = res });
    return Results.Ok(res);
});
app.MapPatch("/api/rooms/reservations/{id:int}/status", async (int id, UpdateStatusRequest req, SapotaDbService db) =>
    Results.Ok(await db.UpdateRoomReservationStatusAsync(id, req.Status)));

app.MapGet("/api/banquets/venues", async (SapotaDbService db) => Results.Ok(await db.GetBanquetVenuesAsync()));
app.MapGet("/api/banquets/food-packages", async (SapotaDbService db) => Results.Ok(await db.GetFoodPackagesAsync()));
app.MapGet("/api/banquets/bookings", async (string? eventDate, SapotaDbService db) =>
    Results.Ok(await db.GetBanquetBookingsAsync(eventDate)));
app.MapPost("/api/banquets/quote", async (BanquetQuoteRequest req, SapotaDbService db) =>
    Results.Ok(await db.GetBanquetQuoteAsync(req)));
app.MapPost("/api/banquets/bookings", async (BookBanquetRequest req, SapotaDbService db, IHubContext<SapotaHub> hub) =>
{
    var res = await db.BookBanquetAsync(req);
    await hub.Clients.All.SendAsync("BookingUpdated", new { module = "Banquets", data = res });
    return Results.Ok(res);
});

app.MapGet("/api/catalog", async (string? profitCenterCode, SapotaDbService db) =>
    Results.Ok(await db.GetCatalogItemsAsync(profitCenterCode)));
app.MapPatch("/api/catalog/{id:int}", async (int id, UpdateCatalogItemRequest req, SapotaDbService db) =>
    Results.Ok(await db.UpdateCatalogItemAsync(id, req)));
app.MapGet("/api/pos/tables", async (SapotaDbService db) => Results.Ok(await db.GetDiningTablesAsync()));
app.MapGet("/api/pos/orders", async (string? profitCenterCode, SapotaDbService db) =>
    Results.Ok(await db.GetPosOrdersAsync(profitCenterCode)));
app.MapPost("/api/pos/orders", async (PlaceOrderRequest req, SapotaDbService db, IHubContext<SapotaHub> hub) =>
{
    var res = await db.PlaceOrderAsync(req);
    await hub.Clients.All.SendAsync("OrderPlaced", new { profitCenter = req.ProfitCenterCode, data = res });
    return Results.Ok(res);
});
app.MapPost("/api/pos/orders/{id:int}/close", async (int id, CloseOrderRequest req, SapotaDbService db, IHubContext<SapotaHub> hub) =>
{
    var res = await db.ClosePosOrderAsync(id, req);
    await hub.Clients.All.SendAsync("OrderPlaced", new { profitCenter = "FNB", closed = true, data = res });
    return Results.Ok(res);
});

app.MapGet("/api/payments", async (string? status, SapotaDbService db) =>
    Results.Ok(await db.GetPaymentsAsync(status)));
app.MapPost("/api/payments", async (SubmitPaymentRequest req, SapotaDbService db, IHubContext<SapotaHub> hub) =>
{
    var res = await db.SubmitPaymentAsync(req);
    await hub.Clients.All.SendAsync("PaymentSubmitted", res);
    return Results.Ok(res);
});
app.MapPost("/api/payments/{id:int}/review", async (int id, ReviewPaymentRequest req, SapotaDbService db, IHubContext<SapotaHub> hub) =>
{
    var res = await db.ReviewPaymentAsync(id, req);
    await hub.Clients.All.SendAsync("PaymentReviewed", res);
    return Results.Ok(res);
});

app.MapGet("/api/accounting/ap", async (SapotaDbService db) => Results.Ok(await db.GetApInvoicesAsync()));
app.MapPost("/api/accounting/ap", async (CreateApInvoiceRequest req, SapotaDbService db) =>
    Results.Ok(await db.CreateApInvoiceAsync(req)));
app.MapPost("/api/accounting/ap/{id:int}/process", async (int id, ProcessApInvoiceRequest req, SapotaDbService db) =>
    Results.Ok(await db.ProcessApInvoiceAsync(id, req)));
app.MapGet("/api/accounting/gl", async (SapotaDbService db) => Results.Ok(await db.GetGlSummaryAsync()));

app.MapGet("/api/geospace/zones", async (SapotaDbService db) => Results.Ok(await db.GetGeoZonesAsync()));
app.MapPut("/api/geospace/zones/{id:int}/calibrate", async (int id, CalibrateGeoZoneRequest req, SapotaDbService db) =>
    Results.Ok(await db.CalibrateGeoZoneAsync(id, req)));
app.MapGet("/api/geospace/arrivals/today", async (SapotaDbService db) => Results.Ok(await db.GetTodaysArrivalsAsync()));
app.MapPost("/api/geospace/ping", async (GeoPingRequest req, SapotaDbService db, IHubContext<SapotaHub> hub) =>
{
    var res = await db.EvaluateGeoPingAsync(req);
    if (res is not null && res.TryGetValue("Triggered", out var trig) && Convert.ToBoolean(trig))
    {
        await hub.Clients.All.SendAsync("MemberArrived", res);
    }
    return Results.Ok(res);
});
app.MapPost("/api/geospace/cooldown/reset", async (ResetGeoCooldownRequest req, SapotaDbService db) =>
    Results.Ok(await db.ResetGeoCooldownAsync(req)));

app.MapPost("/api/jarvis/chat", async (JarvisChatRequest req, JarvisService jarvis) =>
    Results.Ok(await jarvis.ChatAsync(req)));
app.MapPost("/api/jarvis/confirm", async (JarvisConfirmRequest req, JarvisService jarvis) =>
    Results.Ok(await jarvis.ConfirmActionAsync(req)));
app.MapPost("/api/jarvis/transcribe", async (HttpRequest request, JarvisService jarvis) =>
{
    var form = await request.ReadFormAsync();
    var file = form.Files.GetFile("file");
    if (file is null) return Results.BadRequest(new { error = "Audio file is required." });
    var text = await jarvis.TranscribeAudioAsync(file);
    return Results.Ok(new { text });
});

app.MapHub<SapotaHub>("/hubs/sapota");

app.Run();