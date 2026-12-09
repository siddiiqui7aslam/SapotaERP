using System.Data;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Sapota.Api.Models;

namespace Sapota.Api.Services;

public class SapotaDbService
{
    private readonly string _connectionString;

    public SapotaDbService(IConfiguration configuration)
    {
        _connectionString = configuration.GetConnectionString("SapotaDb")
            ?? throw new InvalidOperationException("SapotaDb connection string is missing.");
    }

    private async Task<List<Dictionary<string, object?>>> QueryRowsAsync(
        string sql,
        Action<SqlParameterCollection>? addParams = null,
        CommandType commandType = CommandType.Text)
    {
        var rows = new List<Dictionary<string, object?>>();
        await using var conn = new SqlConnection(_connectionString);
        await conn.OpenAsync();
        await using var cmd = new SqlCommand(sql, conn) { CommandType = commandType };
        addParams?.Invoke(cmd.Parameters);
        await using var reader = await cmd.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            var row = new Dictionary<string, object?>();
            for (int i = 0; i < reader.FieldCount; i++)
            {
                row[reader.GetName(i)] = reader.IsDBNull(i) ? null : reader.GetValue(i);
            }
            rows.Add(row);
        }
        return rows;
    }

    private async Task<List<List<Dictionary<string, object?>>>> QueryMultipleSetsAsync(
        string sql,
        Action<SqlParameterCollection>? addParams = null,
        CommandType commandType = CommandType.StoredProcedure)
    {
        var sets = new List<List<Dictionary<string, object?>>>();
        await using var conn = new SqlConnection(_connectionString);
        await conn.OpenAsync();
        await using var cmd = new SqlCommand(sql, conn) { CommandType = commandType };
        addParams?.Invoke(cmd.Parameters);
        await using var reader = await cmd.ExecuteReaderAsync();
        do
        {
            var rows = new List<Dictionary<string, object?>>();
            while (await reader.ReadAsync())
            {
                var row = new Dictionary<string, object?>();
                for (int i = 0; i < reader.FieldCount; i++)
                {
                    row[reader.GetName(i)] = reader.IsDBNull(i) ? null : reader.GetValue(i);
                }
                rows.Add(row);
            }
            sets.Add(rows);
        } while (await reader.NextResultAsync());

        return sets;
    }

    public Task<List<Dictionary<string, object?>>> GetClubProfileAsync() =>
        QueryRowsAsync("SELECT TOP 1 * FROM sapota.Clubs");

    public Task<List<Dictionary<string, object?>>> GetProfitCentersAsync() =>
        QueryRowsAsync("SELECT * FROM sapota.ProfitCenters ORDER BY ProfitCenterId");

    public Task<List<Dictionary<string, object?>>> UpdateProfitCenterAsync(int id, UpdateProfitCenterRequest req) =>
        QueryRowsAsync(
            "UPDATE sapota.ProfitCenters SET ServiceChargePct = @Svc, TaxPct = @Tax OUTPUT INSERTED.* WHERE ProfitCenterId = @Id",
            p =>
            {
                p.AddWithValue("@Svc", req.ServiceChargePct);
                p.AddWithValue("@Tax", req.TaxPct);
                p.AddWithValue("@Id", id);
            });

    public Task<List<Dictionary<string, object?>>> GetStaffUsersAsync() =>
        QueryRowsAsync("SELECT * FROM sapota.StaffUsers WHERE IsActive = 1 ORDER BY StaffId");

    public Task<List<Dictionary<string, object?>>> GetMembersAsync() =>
        QueryRowsAsync(@"
            SELECT m.*, sapota.FN_GetMemberPendingPayments(m.MemberId) AS PendingPayments
            FROM sapota.Members m
            ORDER BY m.MemberId");

    public async Task<Dictionary<string, object?>?> GetMemberDashboardAsync(int memberId)
    {
        var members = await QueryRowsAsync(@"
            SELECT m.*, sapota.FN_GetMemberPendingPayments(m.MemberId) AS PendingPayments
            FROM sapota.Members m
            WHERE m.MemberId = @MemberId",
            p => p.AddWithValue("@MemberId", memberId));

        if (members.Count == 0) return null;

        var teeTimes = await QueryRowsAsync(
            "SELECT * FROM sapota.TeeTimes WHERE MemberId = @MemberId ORDER BY PlayDate DESC, SlotTime DESC",
            p => p.AddWithValue("@MemberId", memberId));

        var rooms = await QueryRowsAsync(@"
            SELECT rr.*, r.RoomNumber, r.RoomName, r.RoomType
            FROM sapota.RoomReservations rr
            INNER JOIN sapota.Rooms r ON r.RoomId = rr.RoomId
            WHERE rr.MemberId = @MemberId
            ORDER BY rr.CheckInDate DESC",
            p => p.AddWithValue("@MemberId", memberId));

        var banquets = await QueryRowsAsync(@"
            SELECT b.*, v.VenueName, fp.PackageName
            FROM sapota.BanquetBookings b
            INNER JOIN sapota.BanquetVenues v ON v.VenueId = b.VenueId
            LEFT JOIN sapota.FoodPackages fp ON fp.FoodPackageId = b.FoodPackageId
            WHERE b.MemberId = @MemberId
            ORDER BY b.EventDate DESC, b.StartTime DESC",
            p => p.AddWithValue("@MemberId", memberId));

        var folio = await QueryRowsAsync(@"
            SELECT f.*, pc.Code AS ProfitCenterCode, pc.Name AS ProfitCenterName
            FROM sapota.FolioCharges f
            INNER JOIN sapota.ProfitCenters pc ON pc.ProfitCenterId = f.ProfitCenterId
            WHERE f.MemberId = @MemberId
            ORDER BY f.PostedAt DESC",
            p => p.AddWithValue("@MemberId", memberId));

        var payments = await QueryRowsAsync(
            "SELECT * FROM sapota.MemberPayments WHERE MemberId = @MemberId ORDER BY SubmittedAt DESC",
            p => p.AddWithValue("@MemberId", memberId));

        return new Dictionary<string, object?>
        {
            ["member"] = members[0],
            ["teeTimes"] = teeTimes,
            ["roomReservations"] = rooms,
            ["banquetBookings"] = banquets,
            ["folioCharges"] = folio,
            ["payments"] = payments
        };
    }

    public Task<List<Dictionary<string, object?>>> CreateMemberAsync(CreateMemberRequest req) =>
        QueryRowsAsync(@"
            DECLARE @ClubId INT = (SELECT TOP 1 ClubId FROM sapota.Clubs);
            INSERT INTO sapota.Members (
                ClubId, MemberNo, FullName, Email, Phone, MembershipTier,
                GolfHandicap, CreditLimit, DietaryNotes, PreferredTeeWindow
            )
            OUTPUT INSERTED.*
            VALUES (
                @ClubId, @MemberNo, @FullName, @Email, @Phone, @Tier,
                @Handicap, @CreditLimit, @Dietary, @TeeWindow
            )",
            p =>
            {
                p.AddWithValue("@MemberNo", req.MemberNo);
                p.AddWithValue("@FullName", req.FullName);
                p.AddWithValue("@Email", req.Email);
                p.AddWithValue("@Phone", req.Phone);
                p.AddWithValue("@Tier", req.MembershipTier);
                p.AddWithValue("@Handicap", (object?)req.GolfHandicap ?? DBNull.Value);
                p.AddWithValue("@CreditLimit", req.CreditLimit);
                p.AddWithValue("@Dietary", (object?)req.DietaryNotes ?? DBNull.Value);
                p.AddWithValue("@TeeWindow", (object?)req.PreferredTeeWindow ?? DBNull.Value);
            });

    public Task<List<Dictionary<string, object?>>> UpdateMemberStatusAsync(int memberId, UpdateMemberStatusRequest req) =>
        QueryRowsAsync(@"
            UPDATE sapota.Members
            SET MembershipStatus = @Status,
                CreditLimit = ISNULL(@CreditLimit, CreditLimit)
            OUTPUT INSERTED.*
            WHERE MemberId = @MemberId",
            p =>
            {
                p.AddWithValue("@MemberId", memberId);
                p.AddWithValue("@Status", req.MembershipStatus);
                p.AddWithValue("@CreditLimit", (object?)req.CreditLimit ?? DBNull.Value);
            });

    public Task<List<Dictionary<string, object?>>> GetCatalogItemsAsync(string? profitCenterCode = null) =>
        QueryRowsAsync(@"
            SELECT c.*, pc.Code AS ProfitCenterCode, pc.Name AS ProfitCenterName, pc.ServiceChargePct, pc.TaxPct
            FROM sapota.CatalogItems c
            INNER JOIN sapota.ProfitCenters pc ON pc.ProfitCenterId = c.ProfitCenterId
            WHERE (@Code IS NULL OR pc.Code = @Code)
            ORDER BY pc.Code, c.Category, c.Name",
            p => p.AddWithValue("@Code", (object?)profitCenterCode ?? DBNull.Value));

    public Task<List<Dictionary<string, object?>>> UpdateCatalogItemAsync(int itemId, UpdateCatalogItemRequest req) =>
        QueryRowsAsync(@"
            UPDATE sapota.CatalogItems
            SET UnitPrice = ISNULL(@Price, UnitPrice),
                StockQty = ISNULL(@Stock, StockQty),
                IsAvailable = ISNULL(@Avail, IsAvailable)
            OUTPUT INSERTED.*
            WHERE ItemId = @ItemId",
            p =>
            {
                p.AddWithValue("@ItemId", itemId);
                p.AddWithValue("@Price", (object?)req.UnitPrice ?? DBNull.Value);
                p.AddWithValue("@Stock", (object?)req.StockQty ?? DBNull.Value);
                p.AddWithValue("@Avail", (object?)req.IsAvailable ?? DBNull.Value);
            });

    public Task<List<Dictionary<string, object?>>> GetDiningTablesAsync() =>
        QueryRowsAsync("SELECT * FROM sapota.DiningTables ORDER BY TableCode");

    public Task<List<Dictionary<string, object?>>> GetRoomsAsync() =>
        QueryRowsAsync("SELECT * FROM sapota.Rooms ORDER BY RoomNumber");

    public Task<List<Dictionary<string, object?>>> GetBanquetVenuesAsync() =>
        QueryRowsAsync("SELECT * FROM sapota.BanquetVenues WHERE IsActive = 1 ORDER BY VenueId");

    public Task<List<Dictionary<string, object?>>> GetFoodPackagesAsync() =>
        QueryRowsAsync("SELECT * FROM sapota.FoodPackages ORDER BY PricePerGuest");

    public Task<List<Dictionary<string, object?>>> GetTeeTimesAsync(string? playDate = null) =>
        QueryRowsAsync(@"
            SELECT t.*, m.MemberNo, m.FullName, m.MembershipTier, m.GolfHandicap
            FROM sapota.TeeTimes t
            INNER JOIN sapota.Members m ON m.MemberId = t.MemberId
            WHERE (@PlayDate IS NULL OR t.PlayDate = @PlayDate)
            ORDER BY t.PlayDate DESC, t.SlotTime ASC",
            p => p.AddWithValue("@PlayDate", string.IsNullOrWhiteSpace(playDate) ? DBNull.Value : DateTime.Parse(playDate).Date));

    public async Task<Dictionary<string, object?>> BookTeeTimeAsync(BookTeeTimeRequest req)
    {
        var sets = await QueryMultipleSetsAsync("sapota.USP_BookTeeTime", p =>
        {
            p.AddWithValue("@MemberId", req.MemberId);
            p.AddWithValue("@PlayDate", DateTime.Parse(req.PlayDate).Date);
            p.AddWithValue("@SlotTime", TimeSpan.Parse(req.SlotTime));
            p.AddWithValue("@PlayersCount", req.PlayersCount);
            p.AddWithValue("@CartRequested", req.CartRequested);
            p.AddWithValue("@RentalGear", (object?)req.RentalGear ?? DBNull.Value);
            p.AddWithValue("@PostedBy", req.PostedBy);
        });

        return new Dictionary<string, object?>
        {
            ["charge"] = sets.Count > 0 && sets[0].Count > 0 ? sets[0][0] : null,
            ["booking"] = sets.Count > 1 && sets[1].Count > 0 ? sets[1][0] : null
        };
    }

    public Task<List<Dictionary<string, object?>>> UpdateTeeTimeStatusAsync(int teeTimeId, string status) =>
        QueryRowsAsync(
            "UPDATE sapota.TeeTimes SET Status = @Status OUTPUT INSERTED.* WHERE TeeTimeId = @Id",
            p =>
            {
                p.AddWithValue("@Status", status);
                p.AddWithValue("@Id", teeTimeId);
            });

    public Task<List<Dictionary<string, object?>>> GetRoomReservationsAsync() =>
        QueryRowsAsync(@"
            SELECT rr.*, r.RoomNumber, r.RoomName, r.RoomType, m.MemberNo, m.FullName
            FROM sapota.RoomReservations rr
            INNER JOIN sapota.Rooms r ON r.RoomId = rr.RoomId
            INNER JOIN sapota.Members m ON m.MemberId = rr.MemberId
            ORDER BY rr.CheckInDate DESC");

    public async Task<Dictionary<string, object?>> BookRoomAsync(BookRoomRequest req)
    {
        var sets = await QueryMultipleSetsAsync("sapota.USP_BookRoom", p =>
        {
            p.AddWithValue("@MemberId", req.MemberId);
            p.AddWithValue("@RoomId", req.RoomId);
            p.AddWithValue("@CheckInDate", DateTime.Parse(req.CheckInDate).Date);
            p.AddWithValue("@CheckOutDate", DateTime.Parse(req.CheckOutDate).Date);
            p.AddWithValue("@GuestsCount", req.GuestsCount);
            p.AddWithValue("@PostedBy", req.PostedBy);
        });

        return new Dictionary<string, object?>
        {
            ["charge"] = sets.Count > 0 && sets[0].Count > 0 ? sets[0][0] : null,
            ["reservation"] = sets.Count > 1 && sets[1].Count > 0 ? sets[1][0] : null
        };
    }

    public Task<List<Dictionary<string, object?>>> UpdateRoomReservationStatusAsync(int reservationId, string status) =>
        QueryRowsAsync(
            "UPDATE sapota.RoomReservations SET Status = @Status OUTPUT INSERTED.* WHERE ReservationId = @Id",
            p =>
            {
                p.AddWithValue("@Status", status);
                p.AddWithValue("@Id", reservationId);
            });

    public Task<List<Dictionary<string, object?>>> GetBanquetBookingsAsync(string? eventDate = null) =>
        QueryRowsAsync(@"
            SELECT b.*, v.VenueName, fp.PackageName, m.MemberNo, m.FullName
            FROM sapota.BanquetBookings b
            INNER JOIN sapota.BanquetVenues v ON v.VenueId = b.VenueId
            LEFT JOIN sapota.FoodPackages fp ON fp.FoodPackageId = b.FoodPackageId
            INNER JOIN sapota.Members m ON m.MemberId = b.MemberId
            WHERE (@EventDate IS NULL OR b.EventDate = @EventDate)
            ORDER BY b.EventDate DESC, b.StartTime ASC",
            p => p.AddWithValue("@EventDate", string.IsNullOrWhiteSpace(eventDate) ? DBNull.Value : DateTime.Parse(eventDate).Date));

    public async Task<Dictionary<string, object?>?> GetBanquetQuoteAsync(BanquetQuoteRequest req)
    {
        var duration = (decimal)(TimeSpan.Parse(req.EndTime) - TimeSpan.Parse(req.StartTime)).TotalHours;
        if (duration <= 0) throw new InvalidOperationException("End time must be after start time.");

        var rows = await QueryRowsAsync(@"
            SELECT * FROM sapota.FN_CalculateBanquetQuote(@VenueId, @FoodPackageId, @Duration, @Guests, @Gratuity)",
            p =>
            {
                p.AddWithValue("@VenueId", req.VenueId);
                p.AddWithValue("@FoodPackageId", (object?)req.FoodPackageId ?? DBNull.Value);
                p.AddWithValue("@Duration", duration);
                p.AddWithValue("@Guests", req.GuestCount);
                p.AddWithValue("@Gratuity", req.Gratuity);
            });

        return rows.FirstOrDefault();
    }

    public async Task<Dictionary<string, object?>> BookBanquetAsync(BookBanquetRequest req)
    {
        var sets = await QueryMultipleSetsAsync("sapota.USP_BookBanquetEvent", p =>
        {
            p.AddWithValue("@MemberId", req.MemberId);
            p.AddWithValue("@VenueId", req.VenueId);
            p.AddWithValue("@FoodPackageId", (object?)req.FoodPackageId ?? DBNull.Value);
            p.AddWithValue("@EventTitle", req.EventTitle);
            p.AddWithValue("@EventDate", DateTime.Parse(req.EventDate).Date);
            p.AddWithValue("@StartTime", TimeSpan.Parse(req.StartTime));
            p.AddWithValue("@EndTime", TimeSpan.Parse(req.EndTime));
            p.AddWithValue("@GuestCount", req.GuestCount);
            p.AddWithValue("@Gratuity", req.Gratuity);
            p.AddWithValue("@PostedBy", req.PostedBy);
        });

        return new Dictionary<string, object?>
        {
            ["charge"] = sets.Count > 0 && sets[0].Count > 0 ? sets[0][0] : null,
            ["booking"] = sets.Count > 1 && sets[1].Count > 0 ? sets[1][0] : null
        };
    }

    public Task<List<Dictionary<string, object?>>> GetPosOrdersAsync(string? profitCenterCode = null) =>
        QueryRowsAsync(@"
            SELECT o.*, pc.Code AS ProfitCenterCode, pc.Name AS ProfitCenterName,
                   m.MemberNo, m.FullName, m.DietaryNotes, t.TableCode
            FROM sapota.PosOrders o
            INNER JOIN sapota.ProfitCenters pc ON pc.ProfitCenterId = o.ProfitCenterId
            INNER JOIN sapota.Members m ON m.MemberId = o.MemberId
            LEFT JOIN sapota.DiningTables t ON t.TableId = o.TableId
            WHERE (@Code IS NULL OR pc.Code = @Code)
            ORDER BY o.CreatedAt DESC",
            p => p.AddWithValue("@Code", (object?)profitCenterCode ?? DBNull.Value));

    public async Task<Dictionary<string, object?>> PlaceOrderAsync(PlaceOrderRequest req)
    {
        var itemsJson = JsonSerializer.Serialize(
            req.Items,
            new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });

        var sets = await QueryMultipleSetsAsync("sapota.USP_PlaceOrder", p =>
        {
            p.AddWithValue("@MemberId", req.MemberId);
            p.AddWithValue("@ProfitCenterCode", req.ProfitCenterCode);
            p.AddWithValue("@TableId", (object?)req.TableId ?? DBNull.Value);
            p.AddWithValue("@OrderChannel", req.OrderChannel);
            p.AddWithValue("@ServedBy", (object?)req.ServedBy ?? DBNull.Value);
            p.AddWithValue("@Gratuity", req.Gratuity);
            p.AddWithValue("@Notes", (object?)req.Notes ?? DBNull.Value);
            p.AddWithValue("@ItemsJson", itemsJson);
            p.AddWithValue("@CloseToFolio", req.CloseToFolio);
        });

        if (req.CloseToFolio && sets.Count >= 2)
        {
            return new Dictionary<string, object?>
            {
                ["charge"] = sets[0].FirstOrDefault(),
                ["order"] = sets[1].FirstOrDefault()
            };
        }

        return new Dictionary<string, object?>
        {
            ["charge"] = null,
            ["order"] = sets.FirstOrDefault()?.FirstOrDefault()
        };
    }

    public async Task<Dictionary<string, object?>> ClosePosOrderAsync(int orderId, CloseOrderRequest req)
    {
        var orders = await QueryRowsAsync(@"
            SELECT o.*, pc.Code AS ProfitCenterCode
            FROM sapota.PosOrders o
            INNER JOIN sapota.ProfitCenters pc ON pc.ProfitCenterId = o.ProfitCenterId
            WHERE o.OrderId = @OrderId",
            p => p.AddWithValue("@OrderId", orderId));

        if (orders.Count == 0) throw new InvalidOperationException("Order not found.");
        var order = orders[0];
        if (string.Equals(order["OrderStatus"]?.ToString(), "Closed", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Order is already closed.");

        await QueryRowsAsync(@"
            UPDATE sapota.PosOrders SET OrderStatus = 'Closed', Gratuity = @Gratuity WHERE OrderId = @OrderId;
            IF EXISTS (SELECT 1 FROM sapota.PosOrders WHERE OrderId = @OrderId AND TableId IS NOT NULL)
            BEGIN
                UPDATE t SET t.Status = 'Open'
                FROM sapota.DiningTables t
                INNER JOIN sapota.PosOrders o ON o.TableId = t.TableId
                WHERE o.OrderId = @OrderId;
            END",
            p =>
            {
                p.AddWithValue("@OrderId", orderId);
                p.AddWithValue("@Gratuity", req.Gratuity);
            });

        var chargeSets = await QueryMultipleSetsAsync("sapota.USP_PostMemberCharge", p =>
        {
            p.AddWithValue("@MemberId", Convert.ToInt32(order["MemberId"]));
            p.AddWithValue("@ProfitCenterCode", order["ProfitCenterCode"]!.ToString()!);
            p.AddWithValue("@ReferenceType", "PosOrder");
            p.AddWithValue("@ReferenceId", orderId);
            p.AddWithValue("@Description", $"{order["ProfitCenterCode"]} Table Check #{orderId}");
            p.AddWithValue("@Quantity", 1);
            p.AddWithValue("@UnitPrice", Convert.ToDecimal(order["Subtotal"]));
            p.AddWithValue("@Gratuity", req.Gratuity);
            p.AddWithValue("@PostedBy", req.ClosedBy);
        });

        return new Dictionary<string, object?>
        {
            ["orderId"] = orderId,
            ["charge"] = chargeSets.FirstOrDefault()?.FirstOrDefault()
        };
    }

    public Task<List<Dictionary<string, object?>>> GetPaymentsAsync(string? status = null) =>
        QueryRowsAsync(@"
            SELECT p.*, m.MemberNo, m.FullName, m.ArBalance
            FROM sapota.MemberPayments p
            INNER JOIN sapota.Members m ON m.MemberId = p.MemberId
            WHERE (@Status IS NULL OR p.Status = @Status)
            ORDER BY p.SubmittedAt DESC",
            p => p.AddWithValue("@Status", (object?)status ?? DBNull.Value));

    public async Task<Dictionary<string, object?>?> SubmitPaymentAsync(SubmitPaymentRequest req)
    {
        var rows = await QueryRowsAsync("sapota.USP_SubmitMemberPayment", p =>
        {
            p.AddWithValue("@MemberId", req.MemberId);
            p.AddWithValue("@Amount", req.Amount);
            p.AddWithValue("@PaymentMethod", req.PaymentMethod);
            p.AddWithValue("@TransactionRef", req.TransactionRef);
            p.AddWithValue("@Notes", (object?)req.Notes ?? DBNull.Value);
        }, CommandType.StoredProcedure);

        return rows.FirstOrDefault();
    }

    public async Task<Dictionary<string, object?>?> ReviewPaymentAsync(int paymentId, ReviewPaymentRequest req)
    {
        var rows = await QueryRowsAsync("sapota.USP_ReviewMemberPayment", p =>
        {
            p.AddWithValue("@PaymentId", paymentId);
            p.AddWithValue("@Decision", req.Decision);
            p.AddWithValue("@ReviewedBy", req.ReviewedBy);
            p.AddWithValue("@RejectionReason", (object?)req.RejectionReason ?? DBNull.Value);
        }, CommandType.StoredProcedure);

        return rows.FirstOrDefault();
    }

    public Task<List<Dictionary<string, object?>>> GetApInvoicesAsync() =>
        QueryRowsAsync(@"
            SELECT ap.*, gl.AccountName
            FROM sapota.APInvoices ap
            INNER JOIN sapota.GLAccounts gl ON gl.GlCode = ap.GlExpenseCode
            ORDER BY ap.CreatedAt DESC");

    public async Task<Dictionary<string, object?>?> CreateApInvoiceAsync(CreateApInvoiceRequest req)
    {
        var rows = await QueryRowsAsync("sapota.USP_CreateAPInvoice", p =>
        {
            p.AddWithValue("@VendorName", req.VendorName);
            p.AddWithValue("@InvoiceNo", req.InvoiceNo);
            p.AddWithValue("@GlExpenseCode", req.GlExpenseCode);
            p.AddWithValue("@Amount", req.Amount);
            p.AddWithValue("@DueDate", DateTime.Parse(req.DueDate).Date);
        }, CommandType.StoredProcedure);

        return rows.FirstOrDefault();
    }

    public async Task<Dictionary<string, object?>?> ProcessApInvoiceAsync(int invoiceId, ProcessApInvoiceRequest req)
    {
        var rows = await QueryRowsAsync("sapota.USP_ProcessAPInvoice", p =>
        {
            p.AddWithValue("@ApInvoiceId", invoiceId);
            p.AddWithValue("@Action", req.Action);
            p.AddWithValue("@StaffName", req.StaffName);
        }, CommandType.StoredProcedure);

        return rows.FirstOrDefault();
    }

    public async Task<Dictionary<string, object?>> GetGlSummaryAsync()
    {
        var trialBalance = await QueryRowsAsync(@"
            SELECT
                a.GlCode,
                a.AccountName,
                a.AccountType,
                ISNULL(SUM(j.Debit), 0) AS TotalDebit,
                ISNULL(SUM(j.Credit), 0) AS TotalCredit,
                ISNULL(SUM(j.Debit - j.Credit), 0) AS NetBalance
            FROM sapota.GLAccounts a
            LEFT JOIN sapota.GLJournalEntries j ON j.GlCode = a.GlCode
            GROUP BY a.GlCode, a.AccountName, a.AccountType
            ORDER BY a.GlCode");

        var entries = await QueryRowsAsync(@"
            SELECT TOP 50 j.*, a.AccountName
            FROM sapota.GLJournalEntries j
            INNER JOIN sapota.GLAccounts a ON a.GlCode = j.GlCode
            ORDER BY j.EntryId DESC");

        var revenueByProfitCenter = await QueryRowsAsync(@"
            SELECT
                pc.Code,
                pc.Name,
                COUNT(f.ChargeId) AS ChargeCount,
                ISNULL(SUM(f.Subtotal), 0) AS NetSales,
                ISNULL(SUM(f.ServiceCharge), 0) AS TotalServiceCharge,
                ISNULL(SUM(f.Gratuity), 0) AS TotalGratuity,
                ISNULL(SUM(f.Tax), 0) AS TotalTax,
                ISNULL(SUM(f.Total), 0) AS GrossBilled
            FROM sapota.ProfitCenters pc
            LEFT JOIN sapota.FolioCharges f ON f.ProfitCenterId = pc.ProfitCenterId
            GROUP BY pc.Code, pc.Name
            ORDER BY pc.Code");

        return new Dictionary<string, object?>
        {
            ["trialBalance"] = trialBalance,
            ["recentEntries"] = entries,
            ["revenueByProfitCenter"] = revenueByProfitCenter
        };
    }

    public Task<List<Dictionary<string, object?>>> GetGeoZonesAsync() =>
        QueryRowsAsync(@"
            SELECT
                ZoneId, ClubId, ZoneCode, ZoneName, LinkedModule,
                CenterPoint.Lat AS Latitude,
                CenterPoint.Long AS Longitude,
                RadiusMeters, CooldownMinutes, IsActive
            FROM sapota.ClubGeoZones
            ORDER BY ZoneId");

    // public Task<List<Dictionary<string, object?>>> CalibrateGeoZoneAsync(int zoneId, CalibrateGeoZoneRequest req) =>
    //     QueryRowsAsync(@"
    //         UPDATE sapota.ClubGeoZones
    //         SET CenterPoint = GEOGRAPHY::Point(@Lat, @Lng, 4326),
    //             RadiusMeters = ISNULL(@Radius, RadiusMeters)
    //         OUTPUT
    //             INSERTED.ZoneId, INSERTED.ZoneCode, INSERTED.ZoneName, INSERTED.LinkedModule,
    //             INSERTED.CenterPoint.Lat AS Latitude, INSERTED.CenterPoint.Long AS Longitude,
    //             INSERTED.RadiusMeters, INSERTED.CooldownMinutes
    //         WHERE ZoneId = @ZoneId",
    //         p =>
    //         {
    //             p.AddWithValue("@ZoneId", zoneId);
    //             p.AddWithValue("@Lat", req.Latitude);
    //             p.AddWithValue("@Lng", req.Longitude);
    //             p.AddWithValue("@Radius", (object?)req.RadiusMeters ?? DBNull.Value);
    //         });
    // Club coordinates are permanently anchored on the laptop/server; calibration is locked.
    public Task<List<Dictionary<string, object?>>> CalibrateGeoZoneAsync(int zoneId, CalibrateGeoZoneRequest req) =>
        throw new InvalidOperationException("Club geozone coordinates are permanently locked and cannot be recalibrated.");
    public async Task<Dictionary<string, object?>?> EvaluateGeoPingAsync(GeoPingRequest req)
    {
        var rows = await QueryRowsAsync("sapota.USP_EvaluateMemberGeoPing", p =>
        {
            p.AddWithValue("@MemberId", req.MemberId);
            p.AddWithValue("@Latitude", req.Latitude);
            p.AddWithValue("@Longitude", req.Longitude);
        }, CommandType.StoredProcedure);

        return rows.FirstOrDefault();
    }

    public Task<List<Dictionary<string, object?>>> GetTodaysArrivalsAsync() =>
        QueryRowsAsync(@"
            SELECT
                a.ArrivalId, a.ArrivedAt, a.DistanceMeters, a.AcknowledgedBy,
                z.ZoneId, z.ZoneCode, z.ZoneName, z.LinkedModule,
                m.MemberId, m.MemberNo, m.FullName, m.MembershipTier, m.MembershipStatus,
                m.ArBalance, sapota.FN_GetMemberPendingPayments(m.MemberId) AS PendingPayments,
                m.DietaryNotes
            FROM sapota.MemberArrivals a
            INNER JOIN sapota.ClubGeoZones z ON z.ZoneId = a.ZoneId
            INNER JOIN sapota.Members m ON m.MemberId = a.MemberId
            WHERE CAST(a.ArrivedAt AS DATE) = CAST(GETUTCDATE() AS DATE)
            ORDER BY a.ArrivedAt DESC");

    public async Task<Dictionary<string, object?>?> ResetGeoCooldownAsync(ResetGeoCooldownRequest req)
    {
        var rows = await QueryRowsAsync("sapota.USP_ResetGeoCooldown", p =>
        {
            p.AddWithValue("@MemberId", (object?)req.MemberId ?? DBNull.Value);
            p.AddWithValue("@ZoneId", (object?)req.ZoneId ?? DBNull.Value);
        }, CommandType.StoredProcedure);

        return rows.FirstOrDefault();
    }

    public async Task<Dictionary<string, object?>> GetBmsCalendarAsync()
    {
        var teeTimes = await GetTeeTimesAsync();
        var rooms = await GetRoomReservationsAsync();
        var banquets = await GetBanquetBookingsAsync();
        return new Dictionary<string, object?>
        {
            ["teeTimes"] = teeTimes,
            ["roomReservations"] = rooms,
            ["banquetBookings"] = banquets
        };
    }
}