/** Allocate a package/layer number inside the transaction creating its RFI. */
export async function allocateNumber(tx, pkg, layer) {
  const [counter] = await tx.$queryRaw`
    INSERT INTO "RfiCounter" ("packageId", "layerId", "lastNo")
    VALUES (${pkg.id}, ${layer.id}, 1)
    ON CONFLICT ("packageId", "layerId") DO UPDATE SET "lastNo" = "RfiCounter"."lastNo" + 1
    RETURNING "lastNo"`;
  return `${pkg.code}/${layer.name}/${String(counter.lastNo).padStart(4, '0')}`;
}
