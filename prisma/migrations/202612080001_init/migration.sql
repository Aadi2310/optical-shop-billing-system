-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- Required extensions for UUID defaults and indexed partial-text search.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('OWNER', 'STAFF');

-- CreateEnum
CREATE TYPE "salutation" AS ENUM ('MR', 'MRS', 'MS', 'MASTER');

-- CreateEnum
CREATE TYPE "bill_status" AS ENUM ('ACTIVE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "bill_item_code" AS ENUM ('FRAME', 'GLASS', 'OTHERS');

-- CreateEnum
CREATE TYPE "payment_kind" AS ENUM ('ADVANCE', 'BALANCE');

-- CreateEnum
CREATE TYPE "payment_method" AS ENUM ('CASH', 'UPI', 'CARD', 'OTHER');

-- CreateEnum
CREATE TYPE "audit_entity_type" AS ENUM ('BILL', 'SETTINGS', 'USER');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(254) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "user_role" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "token_version" INTEGER NOT NULL DEFAULT 0,
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_settings" (
    "id" SMALLINT NOT NULL DEFAULT 1,
    "shop_name" VARCHAR(80) NOT NULL DEFAULT 'PARIGH OPTICALS',
    "address" TEXT NOT NULL DEFAULT '28, Ganesh Apartment, Ring Road, Pratap Nagar, Nagpur-440022',
    "mobile_numbers" TEXT[] DEFAULT ARRAY['9764106266', '9764176266']::TEXT[],
    "phone" VARCHAR(20) NOT NULL DEFAULT '2286945',
    "bill_prefix" VARCHAR(10) NOT NULL DEFAULT 'PO',
    "footer_notes" TEXT NOT NULL DEFAULT '',
    "terms_text" TEXT NOT NULL DEFAULT '',
    "lens_options" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,

    CONSTRAINT "shop_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(80) NOT NULL,
    "mobile" CHAR(10) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bill_sequences" (
    "seq_key" VARCHAR(40) NOT NULL,
    "last_value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "bill_sequences_pkey" PRIMARY KEY ("seq_key")
);

-- CreateTable
CREATE TABLE "bills" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bill_number" VARCHAR(32) NOT NULL,
    "customer_id" UUID NOT NULL,
    "salutation" "salutation" NOT NULL DEFAULT 'MR',
    "customer_name" VARCHAR(80) NOT NULL,
    "customer_mobile" CHAR(10) NOT NULL,
    "order_date" DATE NOT NULL,
    "frame_model" VARCHAR(60),
    "lens_type_code" VARCHAR(24),
    "lens_type_label" VARCHAR(24),
    "lens_description" VARCHAR(120),
    "total_amount" DECIMAL(12,2) NOT NULL,
    "status" "bill_status" NOT NULL DEFAULT 'ACTIVE',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "shop_snapshot" JSONB NOT NULL,
    "cancelled_at" TIMESTAMPTZ(6),
    "cancelled_by" UUID,
    "cancel_reason" VARCHAR(200),
    "created_by" UUID NOT NULL,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bill_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bill_id" UUID NOT NULL,
    "item_code" "bill_item_code" NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "description" VARCHAR(60),
    "amount" DECIMAL(12,2) NOT NULL,
    "sort_order" SMALLINT NOT NULL,

    CONSTRAINT "bill_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_prescriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customer_id" UUID NOT NULL,
    "bill_id" UUID,
    "patient_name" VARCHAR(80) NOT NULL,
    "r_dist_sph" DECIMAL(4,2),
    "r_dist_cyl" DECIMAL(4,2),
    "r_dist_axis" SMALLINT,
    "r_near_sph" DECIMAL(4,2),
    "r_near_cyl" DECIMAL(4,2),
    "r_near_axis" SMALLINT,
    "l_dist_sph" DECIMAL(4,2),
    "l_dist_cyl" DECIMAL(4,2),
    "l_dist_axis" SMALLINT,
    "l_near_sph" DECIMAL(4,2),
    "l_near_cyl" DECIMAL(4,2),
    "l_near_axis" SMALLINT,
    "recorded_on" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bill_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "kind" "payment_kind" NOT NULL,
    "method" "payment_method" NOT NULL DEFAULT 'CASH',
    "paid_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" VARCHAR(120),
    "recorded_by" UUID NOT NULL,
    "voided_at" TIMESTAMPTZ(6),
    "voided_by" UUID,
    "void_reason" VARCHAR(200),

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "entity_type" "audit_entity_type" NOT NULL,
    "entity_id" TEXT NOT NULL,
    "action" VARCHAR(20) NOT NULL,
    "user_id" UUID NOT NULL,
    "reason" VARCHAR(200),
    "before_json" JSONB,
    "after_json" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "key" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "bill_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "customers_mobile_key" ON "customers"("mobile");

-- CreateIndex
CREATE UNIQUE INDEX "bills_bill_number_key" ON "bills"("bill_number");

-- CreateIndex
CREATE INDEX "bills_order_date_idx" ON "bills"("order_date" DESC, "created_at" DESC);

-- CreateIndex
CREATE INDEX "bills_customer_idx" ON "bills"("customer_id");

-- CreateIndex
CREATE INDEX "bills_mobile_idx" ON "bills"("customer_mobile");

-- CreateIndex
CREATE UNIQUE INDEX "bill_items_bill_id_item_code_key" ON "bill_items"("bill_id", "item_code");

-- CreateIndex
CREATE UNIQUE INDEX "customer_prescriptions_bill_id_key" ON "customer_prescriptions"("bill_id");

-- CreateIndex
CREATE INDEX "presc_customer_idx" ON "customer_prescriptions"("customer_id", "recorded_on" DESC);

-- CreateIndex
CREATE INDEX "payments_bill_idx" ON "payments"("bill_id");

-- CreateIndex
CREATE INDEX "audit_entity_idx" ON "audit_logs"("entity_type", "entity_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idempotency_created_at_idx" ON "idempotency_keys"("created_at");

-- AddForeignKey
ALTER TABLE "shop_settings" ADD CONSTRAINT "shop_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bills" ADD CONSTRAINT "bills_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bills" ADD CONSTRAINT "bills_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bills" ADD CONSTRAINT "bills_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bills" ADD CONSTRAINT "bills_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_items" ADD CONSTRAINT "bill_items_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_prescriptions" ADD CONSTRAINT "customer_prescriptions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_prescriptions" ADD CONSTRAINT "customer_prescriptions_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_voided_by_fkey" FOREIGN KEY ("voided_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "bills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Domain constraints from the technical specification.
ALTER TABLE "users" ADD CONSTRAINT "users_email_lowercase_check" CHECK ("email" = lower("email"));
ALTER TABLE "shop_settings" ADD CONSTRAINT "shop_settings_singleton_check" CHECK ("id" = 1);
ALTER TABLE "shop_settings" ALTER COLUMN "mobile_numbers" SET NOT NULL;
ALTER TABLE "shop_settings" ADD CONSTRAINT "shop_settings_bill_prefix_check" CHECK ("bill_prefix" ~ '^[A-Z0-9]{1,10}$');
ALTER TABLE "customers" ADD CONSTRAINT "customers_mobile_format_check" CHECK ("mobile" ~ '^[6-9][0-9]{9}$');
ALTER TABLE "bills" ADD CONSTRAINT "bills_total_positive_check" CHECK ("total_amount" > 0);
ALTER TABLE "bills" ADD CONSTRAINT "bills_cancelled_at_consistency_check" CHECK (("status" = 'CANCELLED') = ("cancelled_at" IS NOT NULL));
ALTER TABLE "bill_items" ADD CONSTRAINT "bill_items_amount_nonnegative_check" CHECK ("amount" >= 0);
ALTER TABLE "customer_prescriptions" ADD CONSTRAINT "prescriptions_sph_range_check" CHECK (
    ("r_dist_sph" IS NULL OR "r_dist_sph" BETWEEN -20 AND 20 AND MOD(ABS(("r_dist_sph" * 100)::INTEGER), 25) = 0) AND
    ("r_near_sph" IS NULL OR "r_near_sph" BETWEEN -20 AND 20 AND MOD(ABS(("r_near_sph" * 100)::INTEGER), 25) = 0) AND
    ("l_dist_sph" IS NULL OR "l_dist_sph" BETWEEN -20 AND 20 AND MOD(ABS(("l_dist_sph" * 100)::INTEGER), 25) = 0) AND
    ("l_near_sph" IS NULL OR "l_near_sph" BETWEEN -20 AND 20 AND MOD(ABS(("l_near_sph" * 100)::INTEGER), 25) = 0)
);
ALTER TABLE "customer_prescriptions" ADD CONSTRAINT "prescriptions_cyl_range_check" CHECK (
    ("r_dist_cyl" IS NULL OR "r_dist_cyl" BETWEEN -8 AND 8 AND MOD(ABS(("r_dist_cyl" * 100)::INTEGER), 25) = 0) AND
    ("r_near_cyl" IS NULL OR "r_near_cyl" BETWEEN -8 AND 8 AND MOD(ABS(("r_near_cyl" * 100)::INTEGER), 25) = 0) AND
    ("l_dist_cyl" IS NULL OR "l_dist_cyl" BETWEEN -8 AND 8 AND MOD(ABS(("l_dist_cyl" * 100)::INTEGER), 25) = 0) AND
    ("l_near_cyl" IS NULL OR "l_near_cyl" BETWEEN -8 AND 8 AND MOD(ABS(("l_near_cyl" * 100)::INTEGER), 25) = 0)
);
ALTER TABLE "customer_prescriptions" ADD CONSTRAINT "prescriptions_axis_cylinder_check" CHECK (
    ("r_dist_axis" IS NULL OR "r_dist_axis" BETWEEN 1 AND 180) AND ("r_near_axis" IS NULL OR "r_near_axis" BETWEEN 1 AND 180) AND
    ("l_dist_axis" IS NULL OR "l_dist_axis" BETWEEN 1 AND 180) AND ("l_near_axis" IS NULL OR "l_near_axis" BETWEEN 1 AND 180) AND
    (("r_dist_axis" IS NOT NULL) = (COALESCE("r_dist_cyl", 0) <> 0)) AND
    (("r_near_axis" IS NOT NULL) = (COALESCE("r_near_cyl", 0) <> 0)) AND
    (("l_dist_axis" IS NOT NULL) = (COALESCE("l_dist_cyl", 0) <> 0)) AND
    (("l_near_axis" IS NOT NULL) = (COALESCE("l_near_cyl", 0) <> 0))
);
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_positive_check" CHECK ("amount" > 0);

-- Trigram indexes support the name and bill-number searches in Part 1.
CREATE INDEX "customers_name_trgm" ON "customers" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "bills_name_trgm" ON "bills" USING GIN ("customer_name" gin_trgm_ops);

CREATE VIEW "bill_financials" AS
SELECT b."id" AS bill_id,
       b."total_amount",
       COALESCE(SUM(p."amount") FILTER (WHERE p."voided_at" IS NULL), 0)::numeric(12,2) AS paid_amount,
       (b."total_amount" - COALESCE(SUM(p."amount") FILTER (WHERE p."voided_at" IS NULL), 0))::numeric(12,2) AS balance_amount
FROM "bills" b
LEFT JOIN "payments" p ON p."bill_id" = b."id"
GROUP BY b."id";

