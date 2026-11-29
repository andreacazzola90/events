import NextAuth from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { encode as encodeJwt } from 'next-auth/jwt';
import bcrypt from 'bcrypt';
import { prisma } from '@/lib/prisma';
import {
  DEFAULT_JWT_MAX_AGE_SECONDS,
  SESSION_COOKIE_MAX_AGE_SECONDS,
  getAuthJwtMaxAge,
} from '../../../lib/auth-session';

export const authOptions: any = {
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        rememberMe: { label: "Resta collegato", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error('Email e password richiesti');
        }

        const email = credentials.email.trim().toLowerCase();

        const user = await prisma.user.findUnique({
          where: {
            email,
          },
          select: {
            id: true,
            email: true,
            password: true,
            name: true,
            role: true,
            type: true,
          },
        });

        if (!user || !user.password) {
          throw new Error('Credenziali non valide');
        }

        const isPasswordValid = await bcrypt.compare(
          credentials.password,
          user.password
        );

        if (!isPasswordValid) {
          throw new Error('Credenziali non valide');
        }

        const normalizedEmail = (user.email || '').toLowerCase();
        const shouldBeAdmin =
          normalizedEmail === 'andreacazzola90@gmail.com' ||
          normalizedEmail.startsWith('andreacazzola90@') ||
          normalizedEmail.split('@')[0] === 'andreacazzola90';

        const nextRole = shouldBeAdmin ? 'admin' : ((user as any).role || 'user');
        const nextType = shouldBeAdmin ? 'admin' : ((user as any).type || 'user');

        if (shouldBeAdmin && ((user as any).role !== 'admin' || (user as any).type !== 'admin')) {
          try {
            await prisma.user.update({
              where: { id: user.id },
              data: { role: 'admin', type: 'admin' },
            });
          } catch (syncError) {
            console.warn('[NextAuth] Failed to sync admin role/type for andreacazzola90:', syncError);
          }
        }

        return {
          id: user.id.toString(),
          email: user.email,
          name: (user as any).name || null,
          role: nextRole,
          type: nextType,
          rememberMe: credentials.rememberMe === 'true',
        };
      }
    })
  ],
  session: {
    strategy: 'jwt',
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
  },
  jwt: {
    maxAge: DEFAULT_JWT_MAX_AGE_SECONDS,
    encode: (params: Parameters<typeof encodeJwt>[0]) => encodeJwt({
      ...params,
      maxAge: getAuthJwtMaxAge(params.token),
    }),
  },
  pages: {
    signIn: '/auth',
    error: '/auth/error',
  },
  callbacks: {
    async jwt({ token, user, trigger }: any) {
      if (user) {
        token.id = user.id;
        token.email = user.email;
        token.name = user.name;
        token.role = user.role;
        token.type = user.type || user.role || 'user';
        token.rememberMe = user.rememberMe === true;
      }
      if (trigger === 'update' && token.id) {
        const userId = Number(token.id);
        if (Number.isInteger(userId)) {
          try {
            const currentUser = await prisma.user.findUnique({
              where: { id: userId },
              select: { name: true },
            });
            if (currentUser) token.name = currentUser.name;
          } catch (error) {
            console.error('[NextAuth] Failed to refresh the session name:', error);
          }
        }
      }
      return token;
    },
    async session({ session, token }: any) {
      session.expires = new Date(Date.now() + getAuthJwtMaxAge(token) * 1000).toISOString();
      if (session.user) {
        session.user.id = token.id as string;
        session.user.email = token.email as string;
        session.user.name = token.name as string;
        (session.user as any).role = token.role as string | undefined;
        (session.user as any).type = (token.type || token.role || 'user') as string;
      }
      return session;
    }
  },
  secret: process.env.NEXTAUTH_SECRET_KEY,
};

export default (NextAuth as any)(authOptions);
