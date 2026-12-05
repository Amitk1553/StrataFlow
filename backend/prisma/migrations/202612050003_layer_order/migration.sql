-- Allow a complete permutation of positions to commit atomically.
ALTER TABLE "Layer" ADD CONSTRAINT "Layer_position_key"
  UNIQUE USING INDEX "Layer_position_key" DEFERRABLE INITIALLY IMMEDIATE;
