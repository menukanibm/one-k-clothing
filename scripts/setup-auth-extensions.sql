-- ONE-K Auth Extensions: Email OTP Verifications + UserSecurity metadata + DB IP Rate Limits
-- Strictly additive and idempotent. Does NOT alter, drop, or truncate any core table (Users, Roles, etc.).

IF OBJECT_ID('dbo.EmailVerifications', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.EmailVerifications (
    VerificationID INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    Email NVARCHAR(100) NOT NULL UNIQUE,
    FullName NVARCHAR(100) NOT NULL,
    Phone NVARCHAR(20) NULL,
    PasswordHash NVARCHAR(255) NULL,
    OtpHash NVARCHAR(255) NULL,
    ExpiresAt DATETIME2 NOT NULL,
    Attempts INT NOT NULL DEFAULT 0,
    LastSentAt DATETIME2 NOT NULL,
    SendCount INT NOT NULL DEFAULT 1,
    WindowStartAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    Verified BIT NOT NULL DEFAULT 0,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
END;

IF OBJECT_ID('dbo.AuthRateLimits', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.AuthRateLimits (
    RateKey NVARCHAR(160) NOT NULL PRIMARY KEY,
    AttemptCount INT NOT NULL DEFAULT 1,
    WindowStartAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
  );
END;

-- Additive columns on our extension table dbo.UserSecurity (core dbo.Users is untouched)
IF OBJECT_ID('dbo.UserSecurity', 'U') IS NOT NULL
BEGIN
  IF COL_LENGTH('dbo.UserSecurity', 'EmailVerified') IS NULL
  BEGIN
    ALTER TABLE dbo.UserSecurity
      ADD EmailVerified BIT NOT NULL DEFAULT 0;
  END;

  IF COL_LENGTH('dbo.UserSecurity', 'AuthProvider') IS NULL
  BEGIN
    ALTER TABLE dbo.UserSecurity
      ADD AuthProvider NVARCHAR(20) NOT NULL DEFAULT N'password';
  END;

  IF COL_LENGTH('dbo.UserSecurity', 'GoogleSub') IS NULL
  BEGIN
    ALTER TABLE dbo.UserSecurity
      ADD GoogleSub NVARCHAR(100) NULL;
  END;
END;
