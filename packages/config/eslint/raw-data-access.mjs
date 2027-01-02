// @ts-check
import { RAW_DATA_ACCESS_FILES } from './raw-data-access-files.mjs';

/**
 * The dashboard files a plugin's entry point may re-export (route paths, test ids, language lists). They are reachable
 * from server code, so they stay under this gate and framework-free (`dashboard-shared-is-pure`).
 */
export const SERVER_SHARED_DASHBOARD_FILES = [
  '**/plugins/*/dashboard/constants.ts',
  '**/plugins/*/dashboard/document-lang.ts',
];

/** Every plugin source and the server app; tests, dashboards and generated migrations are not production data paths. */
export const RAW_DATA_GUARDED_FILES = ['**/plugins/*/**', 'apps/server/src/**'];
/** No production file may import a plugin's `tests/`, or its `dashboard/` beyond the files above (architecture rules). */
export const RAW_DATA_UNGUARDED_FILES = [
  '**/plugins/*/tests/**',
  '**/plugins/*/dashboard/**',
  ...SERVER_SHARED_DASHBOARD_FILES.map((pattern) => `!${pattern}`),
  'apps/server/src/migrations/**',
];

export const RAW_DATA_ACCESS_MESSAGE =
  'Tenant tables are reached only through TenantRepository or tenantQuery (ADR 0002)';

/**
 * Members of a TypeORM `DataSource`/`EntityManager` or Vendure `TransactionalConnection` that reach any table. The
 * names are specific enough to ban on any receiver.
 */
const RAW_MEMBERS = [
  'getRepository',
  'rawConnection',
  'createQueryBuilder',
  'createQueryRunner',
  'getEntityOrThrow',
  'findOneInChannel',
  'findByIdsInChannel',
].join('|');
const RAW_MEMBER = `/^(${RAW_MEMBERS})$/`;
/** Receivers whose `query()` is raw SQL. `TenantRepository.query(scope, alias)` is the scoped one and stays allowed. */
const SQL_RECEIVER = '/^(ds|dataSource|connection|rawConnection|manager|entityManager|queryRunner)$/i';
const QUERY_CALL = "CallExpression[callee.property.name='query']";
/**
 * `manager` is also an ordinary word (the `manager` role key), so it is banned only where it is an `EntityManager`:
 * read from a data-source-like receiver, or called with an `EntityManager` method.
 */
const MANAGER_OWNER = '/^(ds|dataSource|connection|rawConnection|queryRunner|repository|repo)$/i';
const MANAGER_METHODS = [
  'find|findBy|findOne|findOneBy|findOneOrFail|findOneByOrFail|findAndCount|findAndCountBy|count|countBy|exists|existsBy',
  'save|insert|update|upsert|delete|remove|softDelete|softRemove|restore|recover|increment|decrement|clear',
  'query|createQueryBuilder|getRepository|getTreeRepository|getMongoRepository|withRepository|transaction|release',
].join('|');
const MANAGER = "MemberExpression[property.name='manager']";
const MANAGER_KEY = "ObjectPattern > Property[key.name='manager']";
/** The modules that hand out an unscoped connection, for `import()` and `import('…')` types. */
const RAW_MODULE = '/^(typeorm|@nestjs\\/typeorm|pg)(\\/|$)/';

const RAW_DATA_SELECTORS = [
  // connection.getRepository(...), connection['rawConnection'], connection[`rawConnection`]
  `MemberExpression[property.name=${RAW_MEMBER}]`,
  `MemberExpression[computed=true][property.value=${RAW_MEMBER}]`,
  `MemberExpression[computed=true] > TemplateLiteral.property > TemplateElement[value.cooked=${RAW_MEMBER}]`,
  // const { rawConnection } = connection; const { 'getRepository': repositoryOf } = connection;
  `ObjectPattern > Property[key.name=${RAW_MEMBER}]`,
  `ObjectPattern > Property[key.value=${RAW_MEMBER}]`,
  // dataSource.manager, this.ds.manager, repository.manager, anything.manager.find(...)
  `${MANAGER}[object.name=${MANAGER_OWNER}]`,
  `${MANAGER}[object.property.name=${MANAGER_OWNER}]`,
  `MemberExpression[property.name=/^(${MANAGER_METHODS})$/] > ${MANAGER}.object`,
  // const { manager } = dataSource; const { manager } = this.ds;
  `VariableDeclarator[init.name=${MANAGER_OWNER}] > ${MANAGER_KEY}`,
  `VariableDeclarator[init.property.name=${MANAGER_OWNER}] > ${MANAGER_KEY}`,
  // dataSource.query(SQL), this.ds.query(SQL), anything.query('select …'), anything.query(`select …`)
  `${QUERY_CALL}[callee.object.name=${SQL_RECEIVER}]`,
  `${QUERY_CALL}[callee.object.property.name=${SQL_RECEIVER}]`,
  `${QUERY_CALL}[arguments.0.type=/^(Literal|TemplateLiteral)$/]`,
  // (await import('typeorm')).DataSource, and the type form import('typeorm').DataSource
  `ImportExpression[source.value=${RAW_MODULE}]`,
  `TSImportType > TSLiteralType.argument > Literal[value=${RAW_MODULE}]`,
  `TSImportType > Literal.source[value=${RAW_MODULE}]`,
];

/** `no-restricted-syntax` entries of the data access gate, to merge with a file group's other entries. */
export const RAW_DATA_SYNTAX = RAW_DATA_SELECTORS.map((selector) => ({ selector, message: RAW_DATA_ACCESS_MESSAGE }));

/** TypeORM exports that are, or hand out, an unscoped connection: classes, active-record base and global getters. */
const TYPEORM_NAMES = [
  'default',
  'DataSource',
  'EntityManager',
  'Connection',
  'BaseEntity',
  'getRepository',
  'getManager',
  'getConnection',
  'getConnectionManager',
  'createConnection',
  'createQueryBuilder',
  'getMongoRepository',
  'getTreeRepository',
  'getCustomRepository',
];
/** The type-only deep paths the repository really uses; every other `typeorm/…` path is a way around the names above. */
const TYPEORM_TYPE_PATHS = 'query-builder/QueryPartialEntity|driver/postgres/PostgresConnectionOptions';

/** `no-restricted-imports` paths of the data access gate, to merge with a file group's other entries. */
export const RAW_DATA_IMPORT_PATHS = [
  { name: 'typeorm', importNames: TYPEORM_NAMES, message: RAW_DATA_ACCESS_MESSAGE },
  // Injection decorators, token getters and the module itself: no guarded file needs any of it.
  { name: '@nestjs/typeorm', message: RAW_DATA_ACCESS_MESSAGE },
  // The driver: a `pg` client or pool is a connection no tenant scope applies to.
  { name: 'pg', message: RAW_DATA_ACCESS_MESSAGE },
];

/** `no-restricted-imports` patterns of the data access gate: the deep paths of the same modules. */
export const RAW_DATA_IMPORT_PATTERNS = [
  { regex: `^typeorm/(?!(${TYPEORM_TYPE_PATHS})$)`, message: RAW_DATA_ACCESS_MESSAGE },
  { regex: `^typeorm/(${TYPEORM_TYPE_PATHS})$`, allowTypeImports: true, message: RAW_DATA_ACCESS_MESSAGE },
  { regex: '^(@nestjs/typeorm|pg)/', message: RAW_DATA_ACCESS_MESSAGE },
];

/**
 * The data access gate (CLAUDE.md §3a.9). A flat config block REPLACES the options of a rule set by an earlier block,
 * so this block comes before the framework-free ones, which merge the gate's entries with their own.
 */
export const rawDataAccessConfig = {
  files: RAW_DATA_GUARDED_FILES,
  ignores: [...RAW_DATA_UNGUARDED_FILES, ...RAW_DATA_ACCESS_FILES],
  rules: {
    'no-restricted-syntax': ['error', ...RAW_DATA_SYNTAX],
    'no-restricted-imports': ['error', { paths: RAW_DATA_IMPORT_PATHS, patterns: RAW_DATA_IMPORT_PATTERNS }],
  },
};
