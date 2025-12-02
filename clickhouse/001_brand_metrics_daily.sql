DROP TABLE IF EXISTS collection.brand_metrics_daily_mv;
DROP TABLE IF EXISTS collection.brand_metrics_daily;

-- Tabela de métricas diárias por marca
CREATE TABLE IF NOT EXISTS collection.brand_metrics_daily
(
    brand String,
    metric_date Date,
    product_qty SimpleAggregateFunction(sum, UInt64),
    revenue SimpleAggregateFunction(sum, Float64),
    price_events SimpleAggregateFunction(sum, UInt64),
    projects_state AggregateFunction(uniqExact, String),
    users_state AggregateFunction(uniqExact, String)
)
ENGINE = AggregatingMergeTree
PARTITION BY toYYYYMM(metric_date)
ORDER BY (brand, metric_date)
TTL metric_date + INTERVAL 1 YEAR
SETTINGS index_granularity = 8192;

-- View materializada para alimentar a tabela acima
CREATE MATERIALIZED VIEW IF NOT EXISTS collection.brand_metrics_daily_mv
TO collection.brand_metrics_daily
AS
SELECT
    brand,
    toDate(createdAt) AS metric_date,
    sum(qty) AS product_qty,
    sumIf(salePrice * qty, salePrice > 0) AS revenue,
    sumIf(1, salePrice > 0) AS price_events,
    uniqExactState(sketchupId) AS projects_state,
    uniqExactState(userId) AS users_state
FROM collection.sketchup_project_product
GROUP BY brand, metric_date;

