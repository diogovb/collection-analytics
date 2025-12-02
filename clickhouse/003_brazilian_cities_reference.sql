-- Tabela de referência de cidades brasileiras
-- Usada pela IA para resolver conceitos geográficos como "cidades litorâneas"

CREATE TABLE IF NOT EXISTS reference.brazilian_cities
(
    city_name String,
    state_code LowCardinality(String),
    state_name String,
    population UInt32,
    is_coastal UInt8,  -- 1 = litorânea, 0 = interior
    is_capital UInt8,  -- 1 = capital estadual, 0 = não
    region LowCardinality(String),  -- Norte, Nordeste, Centro-Oeste, Sudeste, Sul
    latitude Float64,
    longitude Float64
)
ENGINE = MergeTree()
ORDER BY (state_code, city_name)
SETTINGS index_granularity = 8192;

-- Índice para buscas por população
ALTER TABLE reference.brazilian_cities ADD INDEX idx_population population TYPE minmax GRANULARITY 1;

-- Índice para buscas por cidade litorânea
ALTER TABLE reference.brazilian_cities ADD INDEX idx_coastal is_coastal TYPE set(2) GRANULARITY 1;

