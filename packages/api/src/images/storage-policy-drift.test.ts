import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTENT_HASH_PATTERN, ENTITY_ID_PATTERN, IMAGE_BUCKETS } from './image-paths';

// The storage.objects policies (DATA-11) and image-paths.ts must accept the same names.
// Reads the latest migration that (re)creates the upload policy.
const MIGRATIONS = join(__dirname, '../../../../supabase/migrations');
const latestPolicySql = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => readFileSync(join(MIGRATIONS, name), 'utf8'))
  .filter((sql) => sql.includes('"Public images: admins can upload"'))
  .pop();

describe('image path rules match the storage policies', () => {
  const sql = (latestPolicySql ?? '').replace(/\s+/g, ' ');
  const idPart = ENTITY_ID_PATTERN.source.replace(/^\^|\$$/g, '');
  const hashPart = CONTENT_HASH_PATTERN.source.replace(/^\^|\$$/g, '');

  it('finds the policy migration', () => {
    expect(latestPolicySql).toBeDefined();
  });

  it.each(Object.entries(IMAGE_BUCKETS))(
    'uses the same folders and name pattern for %s',
    (bucket, folders) => {
      const pattern = `bucket_id = '${bucket}' and name ~ '^(${folders.join('|')})/${idPart}/${hashPart}(\\.thumb)?\\.(webp|jpg|png)$'`;
      // Once in the upload policy and once in the update policy.
      expect(sql.split(pattern)).toHaveLength(3);
    }
  );
});
