import { getCategories } from "@/lib/data";
import ItemForm from "../item-form";

export default async function NewItemPage() {
  return <ItemForm categories={await getCategories()} />;
}
