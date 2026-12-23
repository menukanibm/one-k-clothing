-- ONE-K (K One Clothing) Extension Tables
-- Strictly idempotent (IF NOT EXISTS). Does NOT alter or drop any existing tables.

IF OBJECT_ID('dbo.ShopSettings', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.ShopSettings (
    SettingID INT NOT NULL PRIMARY KEY,
    StoreName NVARCHAR(120) NOT NULL DEFAULT N'ONE-K (K One Clothing)',
    Tagline NVARCHAR(200) NOT NULL DEFAULT N'Curated in Bangkok · Styled for Kurunegala',
    Address NVARCHAR(255) NOT NULL DEFAULT N'21 Bauddhaloka Mawatha, Kurunegala 60000',
    Phone NVARCHAR(40) NOT NULL DEFAULT N'+074 159 9339',
    Email NVARCHAR(120) NOT NULL DEFAULT N'onek.kurunegala@gmail.com',
    OpeningHours NVARCHAR(120) NOT NULL DEFAULT N'Mon – Sun: 8:30 AM – 8:00 PM',
    BangkokStory NVARCHAR(MAX) NULL,
    ReceiptFooter NVARCHAR(255) NOT NULL DEFAULT N'Thank you for shopping at ONE-K! Imported from Bangkok.',
    SupervisorMaxDiscountPct DECIMAL(5,2) NOT NULL DEFAULT 20.00,
    CashierMaxDiscountPct DECIMAL(5,2) NOT NULL DEFAULT 10.00,
    UpdatedBy INT NULL FOREIGN KEY REFERENCES dbo.Users(UserID),
    UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
  );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.ShopSettings WHERE SettingID = 1)
BEGIN
  INSERT INTO dbo.ShopSettings (
    SettingID,
    StoreName,
    Tagline,
    Address,
    Phone,
    Email,
    OpeningHours,
    BangkokStory,
    ReceiptFooter,
    SupervisorMaxDiscountPct,
    CashierMaxDiscountPct
  )
  VALUES (
    1,
    N'ONE-K (K One Clothing)',
    N'Curated in Bangkok · Styled for Kurunegala',
    N'No.21 Bauddhaloka Mawatha, Kurunegala 60000, Sri Lanka',
    N'074 159 9339',
    N'onek.kurunegala@gmail.com',
    N'Mon – Sun: 8:30 AM – 8:00 PM',
    N'Every season our buying team travels to Bangkok''s leading fashion hubs—from Pratunam to Chatuchak and Platinum—to hand-pick silhouettes, fabrics, footwear, and finishing accessories designed for Sri Lanka''s warm climate and modern wardrobe.',
    N'Thank you for shopping at ONE-K! Imported from Bangkok.',
    20.00,
    10.00
  );
END;

IF OBJECT_ID('dbo.OrderMeta', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.OrderMeta (
    OrderID INT NOT NULL PRIMARY KEY FOREIGN KEY REFERENCES dbo.Orders(OrderID),
    DeliveryAddress NVARCHAR(300) NULL,
    DeliveryCity NVARCHAR(100) NULL,
    DeliveryPhone NVARCHAR(30) NULL,
    Notes NVARCHAR(300) NULL,
    CashTendered DECIMAL(10,2) NULL,
    StockRestoredAt DATETIME NULL,
    UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
  );
END;

IF OBJECT_ID('dbo.UserSecurity', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.UserSecurity (
    UserID INT NOT NULL PRIMARY KEY FOREIGN KEY REFERENCES dbo.Users(UserID),
    MustChangePassword BIT NOT NULL DEFAULT 0,
    PasswordChangedAt DATETIME NULL,
    UpdatedAt DATETIME NOT NULL DEFAULT GETDATE()
  );
END;

IF OBJECT_ID('dbo.ReturnMeta', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.ReturnMeta (
    ReturnID INT NOT NULL PRIMARY KEY FOREIGN KEY REFERENCES dbo.ReturnsExchanges(ReturnID),
    ReplacementVariantID INT NULL FOREIGN KEY REFERENCES dbo.ProductVariants(VariantID),
    RequestedBy INT NULL FOREIGN KEY REFERENCES dbo.Users(UserID),
    ResolutionNote NVARCHAR(255) NULL,
    ProcessedAt DATETIME NULL
  );
END;
