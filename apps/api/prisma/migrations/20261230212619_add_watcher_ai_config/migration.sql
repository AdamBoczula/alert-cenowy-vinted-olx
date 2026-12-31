-- AlterTable
ALTER TABLE "watchers" ADD COLUMN     "ai_analyze_images" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ai_match_threshold" INTEGER NOT NULL DEFAULT 75,
ADD COLUMN     "ai_requirements" TEXT,
ADD COLUMN     "ai_review_threshold" INTEGER NOT NULL DEFAULT 45;

-- Domain integrity CHECK constraints (defense-in-depth)
ALTER TABLE "watchers"
  ADD CONSTRAINT "watchers_min_price_non_negative_check"
    CHECK ("min_price" IS NULL OR "min_price" >= 0),
  ADD CONSTRAINT "watchers_max_price_non_negative_check"
    CHECK ("max_price" IS NULL OR "max_price" >= 0),
  ADD CONSTRAINT "watchers_price_range_check"
    CHECK ("min_price" IS NULL OR "max_price" IS NULL OR "min_price" <= "max_price"),
  ADD CONSTRAINT "watchers_ai_match_threshold_range_check"
    CHECK ("ai_match_threshold" >= 0 AND "ai_match_threshold" <= 100),
  ADD CONSTRAINT "watchers_ai_review_threshold_range_check"
    CHECK ("ai_review_threshold" >= 0 AND "ai_review_threshold" <= 100),
  ADD CONSTRAINT "watchers_ai_thresholds_order_check"
    CHECK ("ai_review_threshold" <= "ai_match_threshold");
