import { defineConfig } from 'cypress';
import dotenv from 'dotenv';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';
import { generateUniqueSlug } from './lib/slug-utils';
<<<<<<< Updated upstream
=======
import { DateTime } from 'luxon';
>>>>>>> Stashed changes

dotenv.config();

const prisma = new PrismaClient();

export default defineConfig({
  e2e: {
    baseUrl: 'http://localhost:3000',
    setupNodeEvents(on) {
      on('before:browser:launch', (browser, launchOptions) => {
        if (browser.family === 'chromium' && browser.name === 'chrome') {
          launchOptions.args = launchOptions.args.filter(argument => argument !== '--disable-gpu');
          launchOptions.args.push('--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader');
        }
        return launchOptions;
      });
      // Add custom task for logging performance metrics
      on('task', {
        log(message) {
          console.log(message);
          return null;
        },
        // Seeds a real user directly in the DB so login tests exercise the
        // actual NextAuth credentials flow end-to-end.
        async 'db:seedUser'({ email, password }: { email: string; password: string }) {
          const hashedPassword = await bcrypt.hash(password, 10);
          await prisma.user.upsert({
            where: { email },
            update: { password: hashedPassword },
            create: { email, password: hashedPassword, role: 'user', type: 'user' },
          });
          return null;
        },
        // Cleans up test users created by db:seedUser so runs stay repeatable.
        async 'db:deleteUser'(email: string) {
          await (prisma as any).emailVerificationToken.deleteMany({ where: { email } }).catch(() => null);
          await (prisma as any).passwordResetToken.deleteMany({ where: { email } }).catch(() => null);
          await prisma.user.deleteMany({ where: { email } }).catch(() => null);
          return null;
        },
        // Returns whether a user's email has been marked verified.
        async 'db:isEmailVerified'(email: string) {
          const user = await prisma.user.findUnique({ where: { email } });
          return Boolean((user as any)?.emailVerifiedAt);
        },
        // Seeds a known, non-expired verification token so tests can exercise
        // the verify-email endpoint without depending on real mail delivery.
        async 'db:seedVerificationToken'({ email, token }: { email: string; token: string }) {
          const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
          await (prisma as any).emailVerificationToken.create({
            data: { email, tokenHash, expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
          });
          return null;
        },
        async 'db:seedRelatedViewEvents'({ withBothSections }: { withBothSections: boolean }) {
          const suffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
<<<<<<< Updated upstream
          const date = '2000-01-01';
          const category = `related-view-${suffix}`;
          const ids = await prisma.$transaction(async transaction => {
=======
          const today = DateTime.now().setZone('Europe/Rome').toISODate()!;
          const nextWeek = DateTime.fromISO(today, { zone: 'utc' }).plus({ days: 7 }).toISODate()!;
          const futureDate = DateTime.fromISO(today, { zone: 'utc' }).plus({ days: 14 }).toISODate()!;
          const ids = await prisma.$transaction(async transaction => {
            let date: string;
            do {
              date = DateTime.fromISO('1900-01-01', { zone: 'utc' })
                .plus({ days: crypto.randomInt(36524) }).toISODate()!;
            } while (await transaction.event.findFirst({ where: { date }, select: { id: true } }));
            const highestCategory = await transaction.event.findFirst({
              where: { isPublished: true, date: { gte: today } },
              orderBy: { category: 'desc' },
              select: { category: true },
            });
            const category = `${highestCategory?.category ?? 'test'} z related-${suffix}`;
>>>>>>> Stashed changes
            const primary = await transaction.event.create({
              data: {
                title: `Evento test correlati ${suffix}`,
                description: 'Evento principale per il test delle viste correlate.',
                date,
                time: '18:00',
                location: `Primary-${suffix}`,
                organizer: 'Organizzatore test',
                category,
                price: 'Gratis',
                rawText: 'Evento di test.',
              },
            });
            const relatedIds: number[] = [];
            const count = withBothSections ? 4 : 0;
            for (let index = 0; index < count; index += 1) {
              const related = await transaction.event.create({
                data: {
                  title: `Evento correlato ${suffix} ${index + 1}`,
                  description: 'Evento correlato per il test delle viste.',
                  date,
                  time: `${String(19 + index).padStart(2, '0')}:00`,
                  location: `Related-${suffix}`,
                  organizer: 'Organizzatore test',
                  category: withBothSections ? category : `unrelated-${suffix}`,
                  price: 'Gratis',
                  rawText: 'Evento di test.',
<<<<<<< Updated upstream
=======
                  imageUrl: '/icons/pwa-192.png',
>>>>>>> Stashed changes
                },
              });
              relatedIds.push(related.id);
            }
<<<<<<< Updated upstream
            const similar = await transaction.event.create({
              data: {
                title: `Evento simile ${suffix}`,
                description: 'Evento simile per il test delle viste.',
                date: '2099-12-30',
                time: '18:00',
                location: `Related-${suffix}`,
                organizer: 'Organizzatore test',
                category,
                price: 'Gratis',
                rawText: 'Evento di test.',
              },
            });
            relatedIds.push(similar.id);
            return [primary.id, ...relatedIds];
=======
            const similarIds: number[] = [];
            for (let index = 0; index < 4; index += 1) {
              const similar = await transaction.event.create({
                data: {
                  title: `Evento simile ${suffix} ${index + 1}`,
                  description: 'Evento simile per il test delle viste.',
                  date: futureDate,
                  time: '18:00',
                  location: `Related-${suffix}`,
                  organizer: 'Organizzatore test',
                  category,
                  price: 'Gratis',
                  rawText: 'Evento di test.',
                  imageUrl: '/icons/pwa-192.png',
                },
              });
              similarIds.push(similar.id);
            }
            const selected = await transaction.event.findMany({
              where: {
                isPublished: true,
                id: { not: primary.id },
                date: { gte: today },
                OR: [
                  { category },
                  { location: { contains: primary.location } },
                  { date: { lte: nextWeek } },
                ],
              },
              take: 6,
              orderBy: [{ category: 'desc' }, { date: 'asc' }],
              select: { id: true },
            });
            if (selected.filter(event => similarIds.includes(event.id)).length < 3) {
              throw new Error('Related events fixture did not produce three similar events within the query limit');
            }
            return [primary.id, ...relatedIds, ...similarIds];
>>>>>>> Stashed changes
          });
          const primary = await prisma.event.findUniqueOrThrow({ where: { id: ids[0] } });
          return {
            path: `/events/${generateUniqueSlug(primary.title, primary.id)}`,
            ids,
          };
        },
        async 'db:deleteRelatedViewEvents'(ids: number[]) {
          if (!Array.isArray(ids) || !ids.every(Number.isSafeInteger)) {
            throw new Error('Expected an array of event IDs');
          }
          await prisma.event.deleteMany({ where: { id: { in: ids } } });
          return null;
        },
      });
    },
    viewportWidth: 1280,
    viewportHeight: 720,
    video: false,
    screenshotOnRunFailure: true,
    defaultCommandTimeout: 10000,
  },
});
