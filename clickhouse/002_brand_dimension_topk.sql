DROP TABLE IF EXISTS collection.brand_dimension_topk_mv;
DROP TABLE IF EXISTS collection.brand_dimension_topk;

CREATE TABLE IF NOT EXISTS collection.brand_dimension_topk
(
    brand String,
    dimension LowCardinality(String),
    value String,
    bucket_date Date,
    product_qty SimpleAggregateFunction(sum, UInt64),
    revenue SimpleAggregateFunction(sum, Float64),
    price_events SimpleAggregateFunction(sum, UInt64),
    projects_state AggregateFunction(uniqExact, String),
    users_state AggregateFunction(uniqExact, String),
    any_thumb SimpleAggregateFunction(anyLast, String)
)
ENGINE = AggregatingMergeTree
PARTITION BY toYYYYMM(bucket_date)
ORDER BY (brand, dimension, value, bucket_date)
TTL bucket_date + INTERVAL 1 YEAR
SETTINGS index_granularity = 8192;

CREATE MATERIALIZED VIEW IF NOT EXISTS collection.brand_dimension_topk_mv
TO collection.brand_dimension_topk
AS
WITH
    toDate(createdAt) AS bucket_date,
    arrayZip(
        ['state', 'city', 'email', 'productTitle', 'categoryName', 'assetType'],
        [state, city, email, productTitle, categoryName, assetType]
    ) AS dim_pairs
SELECT
    brand,
    pair.1 AS dimension,
    pair.2 AS value,
    bucket_date,
    sum(qty) AS product_qty,
    sumIf(salePrice * qty, salePrice > 0) AS revenue,
    sumIf(1, salePrice > 0) AS price_events,
    uniqExactState(sketchupId) AS projects_state,
    uniqExactState(userId) AS users_state,
    anyLast(thumb) AS any_thumb
FROM collection.sketchup_project_product
ARRAY JOIN dim_pairs AS pair
WHERE pair.2 != ''
GROUP BY brand, dimension, value, bucket_date;

