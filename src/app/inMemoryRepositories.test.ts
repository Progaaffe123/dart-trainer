import { createInMemoryStore } from './inMemoryRepositories';
import { describeRepositoryContract } from '../testing/repositoryContract';

describeRepositoryContract('inMemory', () => createInMemoryStore());
