import type { Prisma } from "@prisma/client";
import { prisma } from "../core/db.ts";
import { sortByText } from "../utils/sort.ts";

// Data access for pension funds, their official valuations and contributions.
// Valuations/contributions are owned through their fund's userId.
export const pensionRepository = {
  /** Funds with full valuation and contribution history, oldest first. */
  async listFunds(userId: string) {
    const funds = await prisma.pensionFund.findMany({
      where: { userId },
      include: {
        valuations: { orderBy: { date: "asc" } },
        contributions: { orderBy: [{ date: "asc" }, { createdAt: "asc" }] },
      },
    });
    return sortByText(funds, (f) => f.name);
  },

  /** Every valuation (with its fund's currency) for net-worth history. */
  valuationHistory(userId: string) {
    return prisma.pensionValuation.findMany({
      where: { fund: { userId } },
      include: { fund: { select: { currency: true, name: true } } },
      orderBy: { date: "asc" },
    });
  },

  findFund(userId: string, id: string) {
    return prisma.pensionFund.findFirst({ where: { id, userId } });
  },

  createFund(userId: string, data: Omit<Prisma.PensionFundCreateInput, "user">) {
    return prisma.pensionFund.create({ data: { ...data, user: { connect: { id: userId } } } });
  },

  async updateFund(userId: string, id: string, data: Prisma.PensionFundUpdateInput) {
    if (!(await this.findFund(userId, id))) return null;
    return prisma.pensionFund.update({ where: { id }, data });
  },

  async deleteFund(userId: string, id: string) {
    const { count } = await prisma.pensionFund.deleteMany({ where: { id, userId } });
    return count > 0;
  },

  /** One valuation per fund and day: saving the same date again overwrites it. */
  async upsertValuation(
    userId: string,
    fundId: string,
    data: { date: Date; value: number; units?: number | null; note?: string | null },
  ) {
    if (!(await this.findFund(userId, fundId))) return null;
    const { date, ...fields } = data;
    return prisma.pensionValuation.upsert({
      where: { fundId_date: { fundId, date } },
      create: { fundId, date, ...fields },
      update: fields,
    });
  },

  async updateValuation(userId: string, id: string, data: Prisma.PensionValuationUpdateInput) {
    const existing = await prisma.pensionValuation.findFirst({ where: { id, fund: { userId } } });
    if (!existing) return null;
    return prisma.pensionValuation.update({ where: { id }, data });
  },

  async deleteValuation(userId: string, id: string) {
    const { count } = await prisma.pensionValuation.deleteMany({ where: { id, fund: { userId } } });
    return count > 0;
  },

  async createContribution(
    userId: string,
    fundId: string,
    data: Omit<Prisma.PensionContributionUncheckedCreateInput, "fundId">,
  ) {
    if (!(await this.findFund(userId, fundId))) return null;
    return prisma.pensionContribution.create({ data: { ...data, fundId } });
  },

  async updateContribution(userId: string, id: string, data: Prisma.PensionContributionUpdateInput) {
    const existing = await prisma.pensionContribution.findFirst({ where: { id, fund: { userId } } });
    if (!existing) return null;
    return prisma.pensionContribution.update({ where: { id }, data });
  },

  async deleteContribution(userId: string, id: string) {
    const { count } = await prisma.pensionContribution.deleteMany({
      where: { id, fund: { userId } },
    });
    return count > 0;
  },
};
