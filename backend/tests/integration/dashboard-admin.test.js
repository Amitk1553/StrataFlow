import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../../src/app.js';
import { seedDemo } from '../../prisma/seed.js';
import { testClient, migrateTestSchema } from '../test-client.js';
import sharp from 'sharp';
import { weeklyReport } from '../../src/modules/dashboard/exports.js';

const schema = 'dashboard_' + randomUUID().replaceAll('-', '');
const root = testClient();
const prisma = testClient(schema);
let now = new Date();
const app = createApp({ prisma, logger: pino({ level: 'silent' }), clock: () => now });
const tokens = {};
let createdSchema = false;
const api = (method, path, name = 'admin') => request(app)[method]('/api/v1' + path).set('Authorization', tokens[name]);
const upload = (csv,name) => api('put','/packages/PKG-1/plans',name ?? 'manager').type('text/csv').send(csv);
beforeAll(async () => {
  await root.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  createdSchema = true;
  migrateTestSchema(schema);
  await seedDemo(prisma,'Fixture-login-42');
  for (const name of ['admin','manager','alpha','beta','engineer1']) {
    const { body } = await request(app).post('/api/v1/auth/login').send({email:name+'@demo.test',password:'Fixture-login-42'}).expect(200);
    tokens[name] = 'Bearer ' + body.data.token;
  }
},30000);
afterAll(async () => {
  await prisma.$disconnect();
  try {
    if (createdSchema) await root.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await root.$disconnect();
  }
});

it('serves a complete package strip and progress, including empty layers', async () => {
  const progress = (await api('get','/packages/PKG-1/progress','manager').expect(200)).body.data;
  expect(progress.map(p => p.kmDone)).toEqual([1,1,0.8,0,0,0]);
  const strip = (await api('get','/packages/PKG-1/strip','engineer1').expect(200)).body.data;
  expect(strip[2].pieces.map(p => [p.startM,p.endM,p.status])).toEqual([
    [0,10000,'NOT_STARTED'],[10000,10500,'APPROVED'],[10500,10700,'NOT_STARTED'],
    [10700,11000,'APPROVED'],[11000,20000,'NOT_STARTED']
  ]);
  expect(strip[2].pieces[1].rfiIds).toHaveLength(1);
  expect(strip[5].pieces).toEqual([{startM:0,endM:20000,status:'NOT_STARTED',rfiIds:[]}]);
  await api('get','/packages/PKG-1/strip','alpha').expect(403);
  await api('get','/packages/PKG-1/progress','beta').expect(404);
});

it('replaces just the uploaded months, validates CSV atomically and audits the replacement', async () => {
  const header = 'month,layer,km\r\n';
  const csv = header+'2026-11,GSB,3\r\n2026-12,GSB,1\r\n2026-12,BC,2';
  await upload(csv,'engineer1').expect(403);
  await upload(csv).expect(200);
  await upload(header+'2026-12,"GSB",1.250').expect(200);
  for (const bad of [header+'2026-12,GSB,21',header+'2026-13,GSB,1',header+'2026-12,GSB,1\n2026-12,GSB,2',
    header+'2026-12,GSB,2\n2026-12,Missing,3','month,km\n2026-12,1']) await upload(bad).expect(400);
  const pkg = await prisma.package.findUniqueOrThrow({where:{code:'PKG-1'}});
  const rows = await prisma.monthlyPlan.findMany({where:{packageId:pkg.id},orderBy:{month:'asc'}});
  expect(rows.map(r => Number(r.plannedKm))).toEqual([3,1.25]);
  const audit = await prisma.auditLog.findFirstOrThrow({where:{action:'REPLACE_MONTHS',entityId:String(pkg.id)},orderBy:{id:'desc'}});
  expect(audit.oldValue).toHaveLength(2);
  expect(audit.newValue).toHaveLength(1);
  now = new Date('2026-12-16T00:00:00Z');
  const comparison = (await api('get','/packages/PKG-1/planned-actual','manager').expect(200)).body.data;
  expect(comparison.find(row => row.layer === 'GSB').series.at(-1).plannedKm).toBe(4.25);
  expect(comparison.find(row => row.layer === 'BC').plannedKmToday).toBe(0);
});

it('returns every old uncovered stretch and detects waiting inspections strictly after 48 hours', async () => {
  const pending = await prisma.rfiRevision.findFirstOrThrow({where:{status:'SUBMITTED'}});
  now = new Date(+pending.submittedAt + 48 * 3600000);
  const stuck = async () => (await api('get','/packages/PKG-2/stuck','manager').expect(200)).body.data;
  expect((await stuck()).waiting).toEqual([]);
  now = new Date(+now+1);
  const result = await stuck();
  expect(result.waiting.map(row => row.rfiId)).toEqual([pending.rfiId]);
  expect(result.stretches.map(r => [r.layer,r.nextLayer,r.startM,r.endM])).toEqual([
    ['Embankment','Subgrade',600,1400],['Embankment','Subgrade',2600,4000]
  ]);
});

it('scopes RFI history including revision snapshots and chronological audit records', async () => {
  const revision = await prisma.rfiRevision.findFirstOrThrow({where:{status:'PARTLY_APPROVED'}});
  const path = '/packages/PKG-2/rfis/'+revision.rfiId+'/history';
  const row = (await api('get',path,'alpha').expect(200)).body.data;
  expect(row.revisions.map(r => r.status)).toEqual(['PARTLY_APPROVED','DRAFT']);
  expect(row.events.map(e => e.entity)).toContain('segment');
  expect(row.events.map(e => e.id)).toEqual(row.events.map(e => e.id).sort((a,b) => a-b));
  await api('get',path,'beta').expect(404);
});

it('provisions users, packages and membership, enforces admin access and preserves public-only audit data', async () => {
  await api('get','/admin/users','manager').expect(403);
  const orgs = (await api('get','/admin/organisations').expect(200)).body.data;
  const users = (await api('get','/admin/users').expect(200)).body.data;
  const owner = users.find(u => u.role === 'ADMIN');
  const input = {email:'new@demo.test',role:'CONTRACTOR',password:'Demo-test-123'};
  await api('post','/admin/users').send(input).expect(422);
  const account = (await api('post','/admin/users').send({...input,organisationId:orgs[0].id}).expect(201)).body.data;
  await api('post','/admin/users').send({...input,organisationId:orgs[0].id}).expect(409);
  await api('patch','/admin/users/'+account.id).send({email:'updated@demo.test'}).expect(200);
  const login = await request(app).post('/api/v1/auth/login').send({email:'updated@demo.test',password:input.password}).expect(200);
  tokens.new = 'Bearer '+login.body.data.token;
  const pkg = (await api('post','/admin/packages').send({code:'B6',memberIds:[account.id]}).expect(201)).body.data;
  expect(pkg.lengthM).toBe(20000);
  expect((await api('get','/admin/packages').expect(200)).body.data.map(p => p.id)).toContain(pkg.id);
  await api('get','/packages/B6/rfis','new').expect(200);
  await api('put','/admin/packages/B6/members').send({memberIds:[owner.id,2147483647]}).expect(400);
  await api('get','/packages/B6/rfis','new').expect(200);
  await api('put','/admin/packages/B6/members').send({memberIds:[owner.id]}).expect(200);
  await api('get','/packages/B6/rfis','new').expect(404);
  const logs = await prisma.auditLog.findMany({where:{entity:'user',entityId:String(account.id)}});
  expect(logs).toHaveLength(2);
  for (const log of logs) {
    expect(log.newValue).not.toHaveProperty('passwordHash');
    expect(log.newValue).not.toHaveProperty('password');
  }
});

it('changes stored layer positions atomically and rejects invalid orders', async () => {
  const rows = (await api('get','/admin/layers').expect(200)).body.data;
  const layerIds = rows.map(row => row.id);
  const reorder = list => api('put','/admin/layers/order').send({layerIds:list});
  await reorder(layerIds.toReversed()).expect(422);
  const unsupported = [...layerIds];
  [unsupported[1], unsupported[3]] = [unsupported[3], unsupported[1]];
  await reorder(unsupported).expect(422);
  await reorder(layerIds.map(() => layerIds[0])).expect(400);
  [layerIds[3],layerIds[4]] = [layerIds[4],layerIds[3]];
  const ordered = (await reorder(layerIds).expect(200)).body.data;
  expect(ordered.map(row => row.id)).toEqual(layerIds);
  expect(ordered.map(row => row.position)).toEqual([1,2,3,4,5,6]);
});

it('checks anonymous access, role restrictions and package membership for every documented operation', async () => {
  const spec = (await request(app).get('/api/v1/openapi.json').expect(200)).body;
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(methods)) {
      if (op.security?.length === 0) continue;
      const url = path.replace('{code}', 'PKG-1').replace('{id}', '1').replace('{revisionNo}', '0');
      await request(app)[method]('/api/v1' + url).expect(401);
      if (path.startsWith('/packages/{code}')) await api(method, url, 'beta').expect(404);
      if (path.startsWith('/admin/')) {
        for (const name of ['manager','alpha','engineer1']) await api(method,url,name).expect(403);
      } else if (method !== 'get' && path.includes('/rfis')) {
        const forbidden = /schedule|inspect|decision/.test(path) ? ['admin','manager','alpha'] : ['admin','manager','engineer1'];
        for (const name of forbidden) await api(method,url,name).expect(403);
      } else if (path.endsWith('/plans')) {
        for (const name of ['admin','alpha','engineer1']) await api(method,url,name).expect(403);
      } else if (/progress|strip|planned-actual|weekly|stuck|members/.test(path)) {
        await api(method,url,'alpha').expect(403);
        if (path.endsWith('/members')) await api(method,url,'engineer1').expect(403);
      }
    }
  }
  await request(app).get('/api/v1/health').expect(200);
  const packages = (await api('get','/packages','beta').expect(200)).body.data;
  expect(packages.map(p => p.code)).toEqual(['PKG-2']);
  expect((await api('get','/packages/PKG-2/layers','beta').expect(200)).body.data).toHaveLength(6);
  const ownAdmin = await prisma.user.create({data:{email:'outsider@demo.test',role:'ADMIN',
    passwordHash:(await prisma.user.findFirstOrThrow({where:{role:'ADMIN'}})).passwordHash}});
  const login = await request(app).post('/api/v1/auth/login').send({email:ownAdmin.email,password:'Fixture-login-42'}).expect(200);
  await request(app).put('/api/v1/admin/packages/PKG-1/members').set('Authorization','Bearer '+login.body.data.token)
    .send({memberIds:[ownAdmin.id]}).expect(404);
});

it('invalidates existing JWTs after a password or role change', async () => {
  const user = (await api('post','/admin/users').send({email:'review@demo.test',password:'review-old',role:'ENGINEER'}).expect(201)).body.data;
  const login = async password => (await request(app).post('/api/v1/auth/login').send({email:user.email,password}).expect(200)).body.data.token;
  const check = token => request(app).get('/api/v1/packages').set('Authorization','Bearer '+token);
  const token = await login('review-old');
  await check(token).expect(200);
  await api('patch','/admin/users/'+user.id).send({password:'review-new'}).expect(200);
  await check(token).expect(401);
  const newToken = await login('review-new');
  await api('patch','/admin/users/'+user.id).send({role:'PROJECT_MANAGER'}).expect(200);
  await check(newToken).expect(401);
});

it('reads inclusive UTC as-of progress and produces a weekly PDF and the matching PNG strip', async () => {
  now = new Date();
  const pkg = await prisma.package.findUniqueOrThrow({where:{code:'PKG-1'}});
  const approved = await prisma.segment.findFirstOrThrow({where:{packageId:pkg.id,revision:{rfi:{layer:{name:'GSB'}}}}});
  const date = approved.approvedAt.toISOString().slice(0,10);
  const previous = new Date(new Date(date+'T00:00:00Z').getTime()-86400000).toISOString().slice(0,10);
  const km = async asOf => (await api('get','/packages/PKG-1/progress?asOf='+asOf,'manager').expect(200))
    .body.data.find(r => r.layer === 'GSB').kmDone;
  expect(await km(previous)).toBe(0);
  expect(await km(date)).toBe(0.8);
  for (const endpoint of ['progress?asOf=2030-02-30','weekly.pdf?weekOf=9999-12-31']) {
    await api('get','/packages/PKG-1/'+endpoint,'manager').expect(400);
  }
  const report = await weeklyReport(prisma,pkg,date,now);
  expect(report.rows.find(r => r.layer === 'GSB')).toMatchObject({weekKm:0.8,totalKm:0.8});
  const pdf = await api('get','/packages/PKG-1/weekly.pdf?weekOf='+date,'manager').expect(200).expect('Content-Type',/application\/pdf/);
  expect(pdf.headers['content-disposition']).toContain('PKG-1-');
  expect(pdf.body.subarray(0,5).toString()).toBe('%PDF-');
  expect(pdf.body.toString('latin1').trimEnd().endsWith('%%EOF')).toBe(true);
  const png = await api('get','/packages/PKG-1/strip.png','engineer1').expect(200).expect('Content-Type',/image\/png/);
  const pixels = sharp(png.body);
  expect(await pixels.metadata()).toMatchObject({format:'png',width:1200,height:410});
  const rgb = (x,y) => sharp(png.body).extract({left:x,top:y,width:1,height:1}).removeAlpha().raw().toBuffer();
  expect([...await rgb(660,190)]).toEqual([39,128,83]);
  expect([...await rgb(680,190)]).toEqual([220,226,232]);
  const label = await sharp(png.body).extract({left:20,top:178,width:95,height:28}).greyscale().raw().toBuffer();
  expect(label.some(value => value < 80)).toBe(true);
});

it('serves Swagger UI, bearer authentication and the documented operations', async () => {
  await request(app).get('/api-docs/').expect(200).expect(/Swagger UI/i);
  await request(app).get('/api-docs/swagger-ui-bundle.js').expect(200);
  const spec = (await request(app).get('/api/v1/openapi.json').expect(200)).body;
  expect(spec.openapi).toBe('3.1.0');
  expect(spec.components.securitySchemes.bearer.scheme).toBe('bearer');
  expect(spec.paths['/packages/{code}/plans'].put.requestBody.content['text/csv']).toBeDefined();
  const base = '/packages/{code}';
  const rev = base + '/rfis/{id}/revisions/{revisionNo}';
  const expected = [
    'get /health','post /auth/login','post /auth/register','get /auth/me','get /packages','get '+base+'/layers','get '+base+'/weekly.pdf','get '+base+'/strip.png',
    'get '+base+'/members','get '+base+'/rfis','post '+base+'/rfis',
    'get '+base+'/rfis/{id}','get '+base+'/rfis/{id}/history','patch '+rev,
    ...['submit','schedule','inspect','decision'].map(action => 'post '+rev+'/'+action),
    ...['progress','strip','planned-actual','stuck'].map(report => 'get '+base+'/'+report),'put '+base+'/plans',
    'get /admin/packages','post /admin/packages','put /admin/packages/{code}/members','get /admin/layers',
    'put /admin/layers/order','get /admin/users','post /admin/users','patch /admin/users/{id}','get /admin/organisations'
  ];
  expect(Object.entries(spec.paths).flatMap(([path, methods]) => Object.keys(methods).map(m => m+' '+path)).sort()).toEqual(expected.sort());
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const op of Object.values(methods)) {
      expect(op.parameters.filter(p => p.in === 'path').map(p => p.name)).toEqual([...path.matchAll(/\{(\w+)\}/g)].map(m => m[1]));
      expect(op.responses['200'] ?? op.responses['201']).toBeDefined();
    }
  }
});
