-- Forecast waves come from the National Weather Service grid cell under each sample point.
-- The cell is looked up once and kept here, so each refresh fetches only the grid data.
alter table public.model_points add column if not exists nws jsonb;
