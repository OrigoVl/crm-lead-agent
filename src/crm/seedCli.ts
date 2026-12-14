import 'dotenv/config';
import { CrmRepo } from './repo';

const file = process.env.CRM_DB_PATH ?? 'data/crm.db';
const repo = new CrmRepo(file);
repo.seed();
console.log(
  `Seeded ${file}: ${repo.count('contacts')} contacts, ${repo.count('companies')} companies, ${repo.count('listings')} listings, ${repo.count('brokers')} brokers`,
);
