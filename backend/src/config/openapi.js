const string = { type: 'string' };
const int = { type: 'integer' };
const num = { type: 'number' };
const time = { type: 'string', format: 'date-time' };
const list = items => ({ type: 'array', items });
const obj = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const nullable = schema => ({ anyOf: [schema, { type: 'null' }] });
const ref = name => ({ $ref: '#/components/schemas/' + name });
const ids = list(int);
const range = obj({ startM: int, endM: int });
const role = { enum: ['ADMIN','CONTRACTOR','ENGINEER','PROJECT_MANAGER'] };
const user = { email: { type: 'string', format: 'email' }, role, organisationId: nullable(int) };
const password = { type: 'string', format: 'password', writeOnly: true };
const version = { expectedVersion: int };
const draft = { description: string, requestedRanges: list(ref('Range')) };
const revision = { revisionNo: int, status: string };
const rfi = { id: int, number: string, organisationId: int, packageId: int, layerId: int };
const layer = { layerId: int, layer: string };
const pkg = { id: int, code: string, lengthM: int };
const schemas = {
  Range: range, User: obj({ id: int, ...user }), Layer: obj({ id: int, name: string, position: int }),
  Package: obj(pkg), RfiSummary: obj({ ...rfi, revisions: list(obj({ ...revision, displayNumber: string })) }),
  Segment: obj({ ...range.properties, id: int, packageId: int, layerId: int, revisionId: int, state: string, approvedAt: nullable(time) }),
  Revision: obj({ ...draft, ...revision, displayNumber: string, id: int, version: int, rfiId: int, packageId: int, layerId: int,
    submittedAt: nullable(time), scheduledAt: nullable(time), inspectedAt: nullable(time), decidedAt: nullable(time),
    decisionReason: nullable(string), segments: list(ref('Segment')) }),
  Rfi: obj({ ...rfi, revisions: list(ref('Revision')) }),
  AuditEvent: obj({ id: int, actorId: int, entity: string, entityId: string, action: string, createdAt: time, oldValue: {}, newValue: {} }),
  Error: obj({ success: { const: false }, error: obj({ code: string, message: string, details: {} }) })
};
const paths = {};
const json = schema => ({ 'application/json': { schema } });
const errors = {400:'Invalid input',401:'Login required or credentials invalid',403:'Role forbidden',404:'Resource unavailable in this scope',
  409:'Conflict or stale version',413:'Body too large',422:'Business rule failed',429:'Login limit reached',500:'Internal error',503:'Database unavailable'};

function op(method, path, summary, description, output, { body, csv, created, publicApi, codes = [] } = {}) {
  const parameters = [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    in: 'path', required: true, name, schema: name === 'code' ? string : int
  }));
  const responses = { [created ? 201 : 200]: { description: 'Success', content: json(obj({ success: { const: true }, data: output })) } };
  for (const code of new Set([500,...codes,...(body || csv ? [400,413] : []),...(publicApi ? [] : [401])])) {
    responses[code] = { description: errors[code], content: json(ref('Error')) };
  }
  const operation = { summary, description, parameters, responses };
  if (publicApi) operation.security = [];
  if (body) operation.requestBody = { required: true, content: json({ ...body, additionalProperties: false }) };
  if (csv) operation.requestBody = { required: true, content: { 'text/csv': { schema: string, example: 'month,layer,km\n2026-12,GSB,1.250' } } };
  (paths[path] ??= {})[method] = operation;
}

op('get','/health','Database readiness','Executes a PostgreSQL query.',obj({status:string,database:string}),{publicApi:true,codes:[503]});
op('post','/auth/login','Log in','Returns a one-hour JWT. Ten failed attempts per IP in fifteen minutes.',obj({token:string}),
  {body:obj({email:user.email,password}),publicApi:true,codes:[401,429]});
const base = '/packages/{code}';
op('post','/auth/register','Create an account','Creates an isolated contractor account with no package memberships. Passwords must fit within 72 UTF-8 bytes. Sign in using the same credentials.',
  ref('User'),{body:obj({email:user.email,password:{...password,minLength:8}}),publicApi:true,created:true,codes:[409,429]});
op('get','/auth/me','Current account','Returns the authenticated account and its current role.',ref('User'));
const rfis = base + '/rfis';
const detail = rfis + '/{id}';
const rev = detail + '/revisions/{revisionNo}';
const member = { codes:[403,404] };
op('get','/packages','My packages','Lists the authenticated user’s current memberships.',list(ref('Package')));
op('get',base+'/layers','Package layer catalogue','All package members. Layer ids are in construction order.',list(ref('Layer')),{codes:[404]});
op('get',rfis,'List RFIs','Package members. Contractor reads are scoped to their organisation.',list(ref('RfiSummary')),{codes:[404]});
op('get',detail,'RFI detail','Returns all revisions and segments in caller scope.',ref('Rfi'),{codes:[400,404]});
op('get',detail+'/history','RFI history','Scoped revisions and chronological audit events.',
  obj({number:string,revisions:list(ref('Revision')),events:list(ref('AuditEvent'))}),{codes:[400,404]});
op('post',rfis,'Create draft','Contractor. Use nonempty disjoint ranges in integer metres.',ref('Rfi'),
  {body:obj({layerId:int,...draft}),created:true,...member});
op('patch',rev,'Edit draft','Contractor. Supply at least one of description or requestedRanges.',ref('Rfi'),
  {body:obj({...version,...draft},['expectedVersion']),codes:[403,404,409]});
for (const [action,description,body] of [
  ['submit','Contractor. Checks lower-layer approval and curing for every requested stretch, then active overlaps. A 422 can include missingRanges (unapproved) and curingRanges with startM, endM and UTC eligibleAt. The exact deadline is eligible.',obj(version)],
  ['schedule','Engineer. Appointment defaults to now.',obj({...version,scheduledAt:time},['expectedVersion'])],
  ['inspect','Engineer. Records inspection once the scheduled time arrives.',obj(version)],
  ['decision','Engineer. Empty approvedRanges rejects all work. Any rejection requires a reason and creates a new draft.',
    obj({...version,approvedRanges:list(ref('Range')),reason:string},['expectedVersion','approvedRanges'])]
]) op('post',rev+'/'+action,action+' revision',description,ref('Rfi'),{body,codes:[403,404,409,422]});
op('get',base+'/members','Package roster','Member admins and project managers.',list(ref('User')),member);
const staff = 'Member admins, managers and engineers. ';
op('get',base+'/progress','Layer progress',staff+'Union length of approved segments in km.',list(obj({...layer,kmDone:num})),member);
const dateParameter = (name, description) => ({ in: 'query', name, description, schema: { type: 'string', format: 'date' } });
paths[base+'/progress'].get.parameters.push(dateParameter('asOf','Inclusive UTC day, through today. Defaults to now.'));
paths[base+'/progress'].get.responses[400] = { description: 'Invalid date', content: json(ref('Error')) };
for (const [suffix, mime, summary] of [
  ['weekly.pdf','application/pdf','Download weekly new and cumulative km by layer'],
  ['strip.png','image/png','Download the labelled road strip']
]) {
  const path = base+'/'+suffix;
  op('get',path,summary,staff,{},member);
  paths[path].get.responses[200].content = { [mime]: { schema: { type: 'string', format: 'binary' } } };
}
paths[base+'/weekly.pdf'].get.parameters.push(dateParameter('weekOf','Any day in the UTC Monday–Sunday week; defaults to the current week.'));
paths[base+'/weekly.pdf'].get.responses[400] = { description: 'Invalid date', content: json(ref('Error')) };
op('get',base+'/strip','Road strip',staff+'Sorted pieces cover the full package; rfiIds list all covering non-draft records.',
  list(obj({...layer,pieces:list(obj({...range.properties,status:string,rfiIds:ids}))})),member);
op('get',base+'/planned-actual','Planned against actual',staff+'Monthly cumulative targets, actuals by approval date, and whole days behind the evenly distributed UTC plan.',
  list(obj({...layer,series:list(obj({month:string,plannedKm:num,actualKm:nullable(num)})),actualKm:num,plannedKmToday:num,daysBehind:int})),member);
op('get',base+'/stuck','Stuck work',staff+'Older than 30 days without next-layer work, or waiting over 48 hours for inspection.',
  obj({stretches:list(obj({...layer,nextLayer:string,...range.properties})),waiting:list(obj({rfiId:int,number:string,...revision,submittedAt:time}))}),member);
op('put',base+'/plans','Upload monthly plan CSV','Member project manager. Send raw text/csv with month,layer,km. Each included month replaces that entire package month. Use YYYY-MM, exact layer names and 0–20 km with up to three decimals.',
  obj({months:list(string),rows:int}),{csv:true,...member});
op('get','/admin/packages','List packages','Admin. Lists packages with membership.',list(ref('Package')),{codes:[403]});
op('post','/admin/packages','Create package','Admin. Creates a 20 km package and includes its creator in membership.',
  obj({...pkg,memberIds:ids}),{body:obj({code:string,memberIds:ids},['code']),created:true,codes:[403,409]});
op('put','/admin/packages/{code}/members','Replace membership','Member admin. Supply the complete list of user ids.',obj({memberIds:ids}),
  {body:obj({memberIds:ids}),codes:[403,404,409]});
op('get','/admin/layers','List layers','Admin. Sorted by stored position.',list(ref('Layer')),{codes:[403]});
op('put','/admin/layers/order','Set layer order','Admin. All six distinct ids, Embankment first and BC last.',list(ref('Layer')),
  {body:obj({layerIds:ids}),codes:[403,409,422]});
op('get','/admin/users','List users','Admin. Public account fields only.',list(ref('User')),{codes:[403]});
op('post','/admin/users','Create user','Admin. Contractors require an organisation id.',ref('User'),
  {body:obj({...user,password},['role','email','password']),created:true,codes:[403,409,422]});
op('patch','/admin/users/{id}','Update user','Admin. Supply at least one account field.',ref('User'),
  {body:{...obj({...user,password},[]),minProperties:1},codes:[403,404,409,422]});
op('get','/admin/organisations','List organisations','Admin. Organisation ids for account setup.',list(obj({id:int,name:string})),{codes:[403]});

export const openapi = { openapi:'3.1.0', info:{ title:'StrataFlow API', version:'1.0.0' }, servers:[{url:'/api/v1'}],
  security:[{bearer:[]}], paths, components:{ schemas, securitySchemes:{ bearer:{type:'http',scheme:'bearer',bearerFormat:'JWT'} } } };
