// Regras de domínio e schemas compartilhados entre web e o futuro app mobile.
// Este pacote não pode depender de React, Next.js ou APIs de navegador.
export * from './domain/age';
export * from './domain/password';
export * from './domain/theme';
export * from './schemas/auth';
export * from './schemas/profile';
export type { Database, Tables, TablesInsert, TablesUpdate, Enums } from './db/types';
export * from './domain/media';
export * from './domain/text';
export * from './schemas/social';
export * from './domain/schedule';
export * from './domain/address';
export * from './domain/money';
export * from './domain/commercial';
export * from './schemas/academy';
export * from './domain/journey';
export * from './domain/teacher';
export * from './domain/attendance';
export * from './schemas/journey';
export * from './schemas/business';
export * from './schemas/plans';
