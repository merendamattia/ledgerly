import { prisma } from "../core/db.ts";
import { hashSecret, newSecretToken } from "../utils/secretToken.ts";

export type PersonalApiTokenMetadata = {
  prefix: string;
  suffix: string;
  createdAt: string;
};

export type CreatedPersonalApiToken = {
  token: string;
  metadata: PersonalApiTokenMetadata;
};

const TOKEN_PREFIX = "ledgerly_";

function toMetadata(record: { prefix: string; suffix: string; createdAt: Date }): PersonalApiTokenMetadata {
  return {
    prefix: record.prefix,
    suffix: record.suffix,
    createdAt: record.createdAt.toISOString(),
  };
}

function newToken(userId: string) {
  const { token, ...stored } = newSecretToken(TOKEN_PREFIX, 10);
  return { token, data: { userId, ...stored } };
}

export const personalApiTokenRepository = {
  async findMetadata(userId: string): Promise<PersonalApiTokenMetadata | null> {
    const record = await prisma.personalApiToken.findUnique({
      where: { userId },
      select: { prefix: true, suffix: true, createdAt: true },
    });
    return record ? toMetadata(record) : null;
  },

  async create(userId: string): Promise<CreatedPersonalApiToken> {
    const { token, data } = newToken(userId);
    const record = await prisma.personalApiToken.create({
      data,
      select: { prefix: true, suffix: true, createdAt: true },
    });
    return { token, metadata: toMetadata(record) };
  },

  async rotate(userId: string): Promise<CreatedPersonalApiToken> {
    const { token, data } = newToken(userId);
    const record = await prisma.personalApiToken.upsert({
      where: { userId },
      create: data,
      update: { ...data, createdAt: new Date() },
      select: { prefix: true, suffix: true, createdAt: true },
    });
    return { token, metadata: toMetadata(record) };
  },

  revoke(userId: string) {
    return prisma.personalApiToken.deleteMany({ where: { userId } });
  },

  findUserBySecret(secret: string) {
    return prisma.personalApiToken.findUnique({
      where: { tokenHash: hashSecret(secret) },
      select: { userId: true },
    });
  },
};
