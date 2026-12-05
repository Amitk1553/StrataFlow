/** Allocate a package/layer number inside the transaction creating its RFI. */
export async function allocateNumber(tx, pkg, layer, actorId) {
  const [counter] = await tx.$queryRaw`
    INSERT INTO "RfiCounter" ("packageId", "layerId", "lastNo")
    VALUES (${pkg.id}, ${layer.id}, 1)
    ON CONFLICT ("packageId", "layerId") DO UPDATE SET "lastNo" = "RfiCounter"."lastNo" + 1
    RETURNING "lastNo"`;
  await tx.auditLog.create({ data: { entity: 'rfiCounter', entityId: pkg.id + '/' + layer.id, actorId,
    action: counter.lastNo === 1 ? 'CREATE' : 'INCREMENT',
    ...(counter.lastNo > 1 && { oldValue: { lastNo: counter.lastNo - 1 } }), newValue: { lastNo: counter.lastNo } } });
  return `${pkg.code}/${layer.name}/${String(counter.lastNo).padStart(4, '0')}`;
}
