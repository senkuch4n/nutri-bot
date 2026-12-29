import { cookies } from "next/headers";
import { FoodsLoading } from "./foods-loading";
import { SHELF_COOKIE } from "./foods-shelf";

export default async function AlimentosLoading() {
  return <FoodsLoading shelf={(await cookies()).get(SHELF_COOKIE)?.value ?? null} />;
}
