import { db } from '../server/db';
import { seedDemoAvatars } from '../server/demo-avatars';

try {
  console.log(`Added ${await seedDemoAvatars()} demo portraits.`);
} finally {
  await db.$disconnect();
}
