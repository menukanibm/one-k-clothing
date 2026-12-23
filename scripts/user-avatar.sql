-- ONE-K: Profile Photo (AvatarUrl) + Exchange Details Extension Table
-- Confirmed via INFORMATION_SCHEMA:
--   dbo.Users.UserID is INT NOT NULL (no AvatarUrl column yet).
--   dbo.ReturnsExchanges.ReturnID is INT NOT NULL (cannot store replacement item, price difference, payment method, or defective flag).
--   dbo.OrderMeta currently has NO DeliveredAt column (see note in chat about recording delivery date).
-- Safe to run multiple times (idempotent). No GO batch separators for Somee.com Run scripts.

-- 1. Add nullable AvatarUrl column to dbo.Users if missing
IF OBJECT_ID(N'dbo.Users', N'U') IS NOT NULL
   AND COL_LENGTH(N'dbo.Users', N'AvatarUrl') IS NULL
BEGIN
  ALTER TABLE dbo.Users
    ADD AvatarUrl NVARCHAR(500) NULL;
END;

-- 2. Additive linked table for Exchanges-Only metadata (replacement item, pricing, difference payment, defective flag)
IF OBJECT_ID(N'dbo.ExchangeDetails', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.ExchangeDetails (
    ReturnID INT NOT NULL PRIMARY KEY,
    ReplacementVariantID INT NOT NULL,
    Quantity INT NOT NULL,
    OriginalPaidAmount DECIMAL(10,2) NOT NULL,
    ReplacementAmount DECIMAL(10,2) NOT NULL,
    PriceDifference DECIMAL(10,2) NOT NULL,
    DifferencePaymentMethod NVARCHAR(20) NULL,
    IsDefective BIT NOT NULL DEFAULT 0,
    DefectiveNote NVARCHAR(255) NULL,
    MarkedDefectiveBy INT NULL,
    CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
    UpdatedAt DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_ExchangeDetails_ReturnsExchanges
      FOREIGN KEY (ReturnID) REFERENCES dbo.ReturnsExchanges(ReturnID),
    CONSTRAINT FK_ExchangeDetails_ReplacementVariant
      FOREIGN KEY (ReplacementVariantID) REFERENCES dbo.ProductVariants(VariantID),
    CONSTRAINT FK_ExchangeDetails_MarkedDefectiveBy
      FOREIGN KEY (MarkedDefectiveBy) REFERENCES dbo.Users(UserID),
    CONSTRAINT CK_ExchangeDetails_DifferencePaymentMethod
      CHECK (DifferencePaymentMethod IS NULL OR DifferencePaymentMethod IN (N'Cash', N'Card')),
    CONSTRAINT CK_ExchangeDetails_NonNegativeDiff
      CHECK (PriceDifference >= 0)
  );
END;

IF NOT EXISTS (
  SELECT 1
  FROM sys.indexes
  WHERE name = N'IX_ExchangeDetails_ReplacementVariantID'
    AND object_id = OBJECT_ID(N'dbo.ExchangeDetails')
)
BEGIN
  EXEC(N'CREATE INDEX IX_ExchangeDetails_ReplacementVariantID ON dbo.ExchangeDetails (ReplacementVariantID);');
END;
