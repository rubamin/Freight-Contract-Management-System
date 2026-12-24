/* =====================================================================
   migration_v21.sql - Editable Email Templates and System Remarks
                       (Main Admin)

   Run against FreightContractDB after migration_v20.sql. Safe to re-run:
   every change is guarded. Until it is run, the app keeps sending the
   built-in email text and writing the built-in remark text.

   The LIST of emails and of system remarks is fixed in code:
     server/services/emailTemplates/definitions.js
     server/services/systemRemarks/definitions.js
   These tables only hold what the Main Admin changed. No row = the
   built-in default. "Restore default" deletes the row.

   1) EmailTemplates        - subject / heading / body / button per email
   2) EmailTemplateStatus   - emails the Main Admin STOPPED (no row = sent)
   3) EmailLayout           - single row (ID = 1): logo, header, footer and
                              line colours shared by every email
   4) SystemRemarkTemplates - text of each system-generated remark
                              (invoice audit + deviation, approval
                              timeline, created / updated history)
   ===================================================================== */

-- 1) EmailTemplates
IF OBJECT_ID(N'[dbo].[EmailTemplates]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EmailTemplates] (
        [TemplateKey] VARCHAR(60)    NOT NULL CONSTRAINT [PK_EmailTemplates] PRIMARY KEY,
        [Subject]     NVARCHAR(300)  NOT NULL,
        [Heading]     NVARCHAR(300)  NULL,
        [BodyHtml]    NVARCHAR(MAX)  NOT NULL,
        -- NULL = the built-in button text (e.g. "Sign in")
        [ButtonLabel] NVARCHAR(60)   NULL,
        -- 0 hides the button; NULL / 1 = shown
        [ShowButton]  BIT            NULL,
        [UpdatedBy]   INT            NULL CONSTRAINT [FK_EmailTemplates_UpdatedBy] REFERENCES [dbo].[Users]([UserID]),
        [UpdatedAt]   DATETIME2(3)   NOT NULL CONSTRAINT [DF_EmailTemplates_UpdatedAt] DEFAULT SYSDATETIME()
    );
END
GO

-- 2) EmailTemplateStatus
IF OBJECT_ID(N'[dbo].[EmailTemplateStatus]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EmailTemplateStatus] (
        [TemplateKey] VARCHAR(60)  NOT NULL CONSTRAINT [PK_EmailTemplateStatus] PRIMARY KEY,
        [IsEnabled]   BIT          NOT NULL CONSTRAINT [DF_EmailTemplateStatus_IsEnabled] DEFAULT 1,
        [UpdatedBy]   INT          NULL CONSTRAINT [FK_EmailTemplateStatus_UpdatedBy] REFERENCES [dbo].[Users]([UserID]),
        [UpdatedAt]   DATETIME2(3) NOT NULL CONSTRAINT [DF_EmailTemplateStatus_UpdatedAt] DEFAULT SYSDATETIME()
    );
END
GO

-- 3) EmailLayout
IF OBJECT_ID(N'[dbo].[EmailLayout]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[EmailLayout] (
        [ID]               INT            NOT NULL CONSTRAINT [PK_EmailLayout] PRIMARY KEY
                                          CONSTRAINT [CK_EmailLayout_SingleRow] CHECK ([ID] = 1),
        [ShowLogo]         BIT            NOT NULL CONSTRAINT [DF_EmailLayout_ShowLogo] DEFAULT 1,
        [HeaderHtml]       NVARCHAR(MAX)  NULL,
        [FooterHtml]       NVARCHAR(MAX)  NULL,
        -- Uploaded logo (PNG / JPG / GIF, max 1 MB). NULL = server/assets/email/rubamin-logo.png
        [LogoData]         VARBINARY(MAX) NULL,
        [LogoMime]         VARCHAR(50)    NULL,
        [LogoName]         NVARCHAR(200)  NULL,
        -- #rrggbb; NULL = the built-in colour
        [AccountLineColor] VARCHAR(7)     NULL,
        [LineColor]        VARCHAR(7)     NULL,
        [UpdatedBy]        INT            NULL CONSTRAINT [FK_EmailLayout_UpdatedBy] REFERENCES [dbo].[Users]([UserID]),
        [UpdatedAt]        DATETIME2(3)   NOT NULL CONSTRAINT [DF_EmailLayout_UpdatedAt] DEFAULT SYSDATETIME()
    );
END
GO

-- 4) SystemRemarkTemplates
IF OBJECT_ID(N'[dbo].[SystemRemarkTemplates]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[SystemRemarkTemplates] (
        [TemplateKey]  VARCHAR(60)    NOT NULL CONSTRAINT [PK_SystemRemarkTemplates] PRIMARY KEY,
        [TemplateText] NVARCHAR(1000) NOT NULL,
        [UpdatedBy]    INT            NULL CONSTRAINT [FK_SystemRemarkTemplates_UpdatedBy] REFERENCES [dbo].[Users]([UserID]),
        [UpdatedAt]    DATETIME2(3)   NOT NULL CONSTRAINT [DF_SystemRemarkTemplates_UpdatedAt] DEFAULT SYSDATETIME()
    );
END
GO
