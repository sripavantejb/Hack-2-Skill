import { initFirebaseAdmin } from '../src/server/firebaseAdmin';
import { log } from '../src/server/logger';

async function main(): Promise<void> {
  const target = process.argv[2]?.trim();
  const revoke = process.argv.includes('--revoke');
  if (!target) {
    log('ERROR', 'Usage: node --import tsx scripts/setAdminClaim.ts <uid-or-email> [--revoke]');
    process.exit(1);
  }
  const { auth } = initFirebaseAdmin();
  const user = target.includes('@') ? await auth.getUserByEmail(target) : await auth.getUser(target);
  const existing = user.customClaims ?? {};
  await auth.setCustomUserClaims(user.uid, { ...existing, admin: !revoke });
  log('INFO', 'Updated admin custom claim', { uid: user.uid, admin: !revoke });
}

void main().catch((error: unknown) => {
  log('ERROR', 'Failed to update admin claim', { error: error instanceof Error ? error.message : 'Unknown error' });
  process.exit(1);
});

