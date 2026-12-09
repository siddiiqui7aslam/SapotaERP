namespace Sapota.Api.Models;

public record CreateMemberRequest(
    string MemberNo,
    string FullName,
    string Email,
    string Phone,
    string MembershipTier,
    decimal? GolfHandicap,
    decimal CreditLimit,
    string? DietaryNotes,
    string? PreferredTeeWindow
);

public record UpdateMemberStatusRequest(
    string MembershipStatus,
    decimal? CreditLimit
);

public record BookTeeTimeRequest(
    int MemberId,
    string PlayDate,
    string SlotTime,
    int PlayersCount = 2,
    bool CartRequested = true,
    string? RentalGear = null,
    string PostedBy = "MemberApp"
);

public record UpdateStatusRequest(string Status);

public record BookRoomRequest(
    int MemberId,
    int RoomId,
    string CheckInDate,
    string CheckOutDate,
    int GuestsCount = 2,
    string PostedBy = "MemberApp"
);

public record BanquetQuoteRequest(
    int VenueId,
    int? FoodPackageId,
    string StartTime,
    string EndTime,
    int GuestCount,
    decimal Gratuity = 0
);

public record BookBanquetRequest(
    int MemberId,
    int VenueId,
    int? FoodPackageId,
    string EventTitle,
    string EventDate,
    string StartTime,
    string EndTime,
    int GuestCount,
    decimal Gratuity = 0,
    string PostedBy = "MemberApp"
);

public record OrderItemInput(
    int ItemId,
    int Quantity,
    string? Modifiers = null
);

public record PlaceOrderRequest(
    int MemberId,
    string ProfitCenterCode,
    int? TableId,
    string OrderChannel,
    string? ServedBy,
    decimal Gratuity,
    string? Notes,
    List<OrderItemInput> Items,
    bool CloseToFolio = true
);

public record CloseOrderRequest(
    decimal Gratuity = 0,
    string ClosedBy = "Server"
);

public record UpdateCatalogItemRequest(
    decimal? UnitPrice,
    int? StockQty,
    bool? IsAvailable
);

public record SubmitPaymentRequest(
    int MemberId,
    decimal Amount,
    string PaymentMethod,
    string TransactionRef,
    string? Notes
);

public record ReviewPaymentRequest(
    string Decision,
    string ReviewedBy,
    string? RejectionReason
);

public record CreateApInvoiceRequest(
    string VendorName,
    string InvoiceNo,
    string GlExpenseCode,
    decimal Amount,
    string DueDate
);

public record ProcessApInvoiceRequest(
    string Action,
    string StaffName
);

public record UpdateProfitCenterRequest(
    decimal ServiceChargePct,
    decimal TaxPct
);

public record GeoPingRequest(
    int MemberId,
    double Latitude,
    double Longitude
);

public record CalibrateGeoZoneRequest(
    double Latitude,
    double Longitude,
    int? RadiusMeters
);

public record ResetGeoCooldownRequest(
    int? MemberId,
    int? ZoneId
);

public record JarvisHistoryMessage(
    string Role,
    string Content
);

public record JarvisChatRequest(
    string Message,
    string AppMode,
    string Role,
    int? MemberId,
    string? ActiveScreen,
    List<JarvisHistoryMessage>? History
);

public record JarvisConfirmRequest(
    string ConfirmationId,
    bool Approved
);

public record PendingJarvisAction(
    string ConfirmationId,
    string ToolName,
    string Summary,
    string AppMode,
    string Role,
    int? MemberId,
    string ArgumentsJson,
    DateTime CreatedAtUtc
);

public record JarvisChatResponse(
    string Reply,
    PendingJarvisAction? PendingConfirmation = null,
    object? ExecutedResult = null
);