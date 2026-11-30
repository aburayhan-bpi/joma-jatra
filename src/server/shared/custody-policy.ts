import { UserModel } from "../modules/members/user.model";

/**
 * Returns true if the group currently has at least one active, non-deleted Cashier
 * responsible for holding funds and disbursing payouts.
 */
export async function hasActiveCashierInGroup(): Promise<boolean> {
  const exists = await UserModel.exists({
    role: "CASHIER",
    status: "ACTIVE",
    isDeleted: false,
  });
  return Boolean(exists);
}
