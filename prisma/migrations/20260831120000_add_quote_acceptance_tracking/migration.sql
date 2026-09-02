-- Add customer acceptance tracking to ShareLink and Quotation models

-- ShareLink: add acceptance tracking fields
ALTER TABLE ShareLink ADD COLUMN acceptedAt DATETIME;
ALTER TABLE ShareLink ADD COLUMN declinedAt DATETIME;
ALTER TABLE ShareLink ADD COLUMN declineReason TEXT;
ALTER TABLE ShareLink ADD COLUMN acceptedByName TEXT;
ALTER TABLE ShareLink ADD COLUMN acceptedByIp TEXT;
ALTER TABLE ShareLink ADD COLUMN acceptedByUA TEXT;

-- Quotation: add customer acceptance tracking fields
ALTER TABLE Quotation ADD COLUMN customerAcceptedAt DATETIME;
ALTER TABLE Quotation ADD COLUMN customerDeclinedAt DATETIME;
ALTER TABLE Quotation ADD COLUMN customerDeclineReason TEXT;
ALTER TABLE Quotation ADD COLUMN acceptanceToken TEXT;
CREATE UNIQUE INDEX Quotation_acceptanceToken_key ON Quotation(acceptanceToken);
