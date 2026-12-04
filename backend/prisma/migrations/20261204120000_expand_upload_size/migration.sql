-- File sizes remain exact integers within JavaScript's safe integer range.
ALTER TABLE "UploadFile" ALTER COLUMN "size" TYPE DOUBLE PRECISION;
