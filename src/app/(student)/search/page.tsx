import { getCategories, getMenu } from "@/lib/data";
import SearchClient from "./search-client";

// 05 Search & Filter (UC04 / FR4)
export default async function SearchPage() {
  const [items, categories] = await Promise.all([getMenu(), getCategories()]);
  return <SearchClient items={items} categories={categories} />;
}
