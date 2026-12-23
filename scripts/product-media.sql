-- ONE-K: Product Media Table (Multiple Images & Videos per Product)
-- Confirmed via INFORMATION_SCHEMA: dbo.Products.ProductID is INT NOT NULL.
-- Safe to run multiple times (idempotent). No GO batch separators for Somee.com Run scripts.

IF OBJECT_ID(N'dbo.ProductMedia', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.ProductMedia (
    MediaId INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    ProductId INT NOT NULL,
    MediaType VARCHAR(10) NOT NULL,
    MediaUrl NVARCHAR(500) NOT NULL,
    ColorName NVARCHAR(100) NULL,
    SortOrder INT NOT NULL DEFAULT 0,
    CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_ProductMedia_Products
      FOREIGN KEY (ProductId) REFERENCES dbo.Products(ProductID)
      ON DELETE CASCADE,
    CONSTRAINT CK_ProductMedia_MediaType
      CHECK (MediaType IN ('image', 'video'))
  );
END;

IF NOT EXISTS (
  SELECT 1
  FROM sys.indexes
  WHERE name = N'IX_ProductMedia_ProductId_SortOrder'
    AND object_id = OBJECT_ID(N'dbo.ProductMedia')
)
BEGIN
  EXEC(N'CREATE INDEX IX_ProductMedia_ProductId_SortOrder ON dbo.ProductMedia (ProductId, SortOrder);');
END;
