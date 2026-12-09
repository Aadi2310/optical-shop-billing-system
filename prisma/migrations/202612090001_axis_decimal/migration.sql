ALTER TABLE "customer_prescriptions"
  ALTER COLUMN "r_dist_axis" TYPE DECIMAL(5, 2) USING "r_dist_axis"::DECIMAL(5, 2),
  ALTER COLUMN "r_near_axis" TYPE DECIMAL(5, 2) USING "r_near_axis"::DECIMAL(5, 2),
  ALTER COLUMN "l_dist_axis" TYPE DECIMAL(5, 2) USING "l_dist_axis"::DECIMAL(5, 2),
  ALTER COLUMN "l_near_axis" TYPE DECIMAL(5, 2) USING "l_near_axis"::DECIMAL(5, 2);
