import type { MenuCategoryDTO, MenuItemDTO } from "@gomok/shared";
import { pool } from "../db/pool";
import { NotFoundError, ValidationError } from "../errors";

export type MenuCategoryRow = {
  id: string;
  venue_id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: Date;
};

type MenuItemRow = {
  id: string;
  venue_id: string;
  category_id: string;
  name: string;
  description: string | null;
  price_amount: string | number | null; // numeric(10, 2) comes back from pg as a string
  currency: string;
  image_path: string | null;
  is_available: boolean;
  is_featured: boolean;
  sort_order: number;
  created_at: Date;
};

export interface UpdateMenuCategoryInput {
  name?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export interface CreateMenuItemInput {
  name: string;
  description?: string | null;
  priceAmount?: number | null;
  currency?: string;
  isFeatured?: boolean;
  sortOrder?: number;
}

export interface UpdateMenuItemInput {
  name?: string;
  description?: string | null;
  priceAmount?: number | null;
  isAvailable?: boolean;
  isFeatured?: boolean;
  sortOrder?: number;
  imagePath?: string | null;
}

function itemToDTO(row: MenuItemRow): MenuItemDTO {
  return {
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    description: row.description,
    priceAmount: row.price_amount !== null ? Number(row.price_amount) : null,
    currency: row.currency,
    imageUrl: row.image_path ? `/media/${row.image_path}` : null,
    isAvailable: row.is_available,
    isFeatured: row.is_featured,
    sortOrder: row.sort_order,
  };
}

export const menuService = {
  /** Full menu for a venue, categories with their items nested - what the customer dashboard and public venue page both render directly. */
  async getMenu(venueId: string, includeUnavailable = false): Promise<MenuCategoryDTO[]> {
    const [categories, items] = await Promise.all([
      pool.query<MenuCategoryRow>(
        "select * from menu_categories where venue_id = $1 and is_active = true order by sort_order asc, name asc",
        [venueId]
      ),
      pool.query<MenuItemRow>(
        `select * from menu_items where venue_id = $1 ${includeUnavailable ? "" : "and is_available = true"} order by sort_order asc, name asc`,
        [venueId]
      ),
    ]);
    return categories.rows.map((c) => ({
      id: c.id,
      name: c.name,
      sortOrder: c.sort_order,
      isActive: c.is_active,
      items: items.rows.filter((i) => i.category_id === c.id).map(itemToDTO),
    }));
  },

  /** Note: returns the raw menu_categories row (snake_case), exactly as the original API did. */
  async createCategory(venueId: string, name: string, sortOrder = 0): Promise<MenuCategoryRow> {
    if (!name.trim()) throw new ValidationError("A category name is required");
    const { rows } = await pool.query<MenuCategoryRow>(
      "insert into menu_categories (venue_id, name, sort_order) values ($1, $2, $3) returning *",
      [venueId, name.trim(), sortOrder]
    );
    return rows[0];
  },

  async updateCategory(venueId: string, categoryId: string, patch: UpdateMenuCategoryInput): Promise<void> {
    const existing = await pool.query("select id from menu_categories where id = $1 and venue_id = $2", [
      categoryId,
      venueId,
    ]);
    if (!existing.rows[0]) throw new NotFoundError("Menu category");

    const fields: string[] = [];
    const values: unknown[] = [];
    let i = 1;
    if (patch.name !== undefined) {
      fields.push(`name = $${i++}`);
      values.push(patch.name.trim());
    }
    if (patch.sortOrder !== undefined) {
      fields.push(`sort_order = $${i++}`);
      values.push(patch.sortOrder);
    }
    if (patch.isActive !== undefined) {
      fields.push(`is_active = $${i++}`);
      values.push(patch.isActive);
    }
    if (fields.length === 0) return;
    values.push(categoryId);
    await pool.query(`update menu_categories set ${fields.join(", ")} where id = $${i}`, values);
  },

  async deleteCategory(venueId: string, categoryId: string): Promise<void> {
    await pool.query("delete from menu_categories where id = $1 and venue_id = $2", [categoryId, venueId]);
  },

  async createItem(venueId: string, categoryId: string, input: CreateMenuItemInput): Promise<MenuItemDTO> {
    if (!input.name.trim()) throw new ValidationError("An item name is required");
    const category = await pool.query("select id from menu_categories where id = $1 and venue_id = $2", [
      categoryId,
      venueId,
    ]);
    if (!category.rows[0]) throw new NotFoundError("Menu category");

    const { rows } = await pool.query<MenuItemRow>(
      `insert into menu_items (venue_id, category_id, name, description, price_amount, currency, is_featured, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
      [
        venueId,
        categoryId,
        input.name.trim(),
        input.description ?? null,
        input.priceAmount ?? null,
        input.currency ?? "NGN",
        input.isFeatured ?? false,
        input.sortOrder ?? 0,
      ]
    );
    return itemToDTO(rows[0]);
  },

  async updateItem(venueId: string, itemId: string, patch: UpdateMenuItemInput): Promise<MenuItemDTO> {
    const existing = await pool.query("select id from menu_items where id = $1 and venue_id = $2", [itemId, venueId]);
    if (!existing.rows[0]) throw new NotFoundError("Menu item");

    const fields: string[] = [];
    const values: unknown[] = [];
    let i = 1;
    const map: Record<string, unknown> = {
      name: patch.name?.trim(),
      description: patch.description,
      price_amount: patch.priceAmount,
      is_available: patch.isAvailable,
      is_featured: patch.isFeatured,
      sort_order: patch.sortOrder,
      image_path: patch.imagePath,
    };
    for (const [col, val] of Object.entries(map)) {
      if (val !== undefined) {
        fields.push(`${col} = $${i++}`);
        values.push(val);
      }
    }
    if (fields.length > 0) {
      values.push(itemId);
      await pool.query(`update menu_items set ${fields.join(", ")} where id = $${i}`, values);
    }
    const { rows } = await pool.query<MenuItemRow>("select * from menu_items where id = $1", [itemId]);
    return itemToDTO(rows[0]);
  },

  async deleteItem(venueId: string, itemId: string): Promise<void> {
    await pool.query("delete from menu_items where id = $1 and venue_id = $2", [itemId, venueId]);
  },
};
