var require_menuService = __commonJS({
  "../server/dist/services/menuService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.menuService = void 0;
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    function itemToDTO(row) {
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
        sortOrder: row.sort_order
      };
    }
    exports2.menuService = {
      /** Full menu for a venue, categories with their items nested - what the customer dashboard and public venue page both render directly. */
      async getMenu(venueId, includeUnavailable = false) {
        const [categories, items] = await Promise.all([
          pool_12.pool.query("select * from menu_categories where venue_id = $1 and is_active = true order by sort_order asc, name asc", [venueId]),
          pool_12.pool.query(`select * from menu_items where venue_id = $1 ${includeUnavailable ? "" : "and is_available = true"} order by sort_order asc, name asc`, [venueId])
        ]);
        return categories.rows.map((c) => ({
          id: c.id,
          name: c.name,
          sortOrder: c.sort_order,
          isActive: c.is_active,
          items: items.rows.filter((i) => i.category_id === c.id).map(itemToDTO)
        }));
      },
      async createCategory(venueId, name, sortOrder = 0) {
        if (!name.trim())
          throw new errors_1.ValidationError("A category name is required");
        const { rows } = await pool_12.pool.query("insert into menu_categories (venue_id, name, sort_order) values ($1, $2, $3) returning *", [
          venueId,
          name.trim(),
          sortOrder
        ]);
        return rows[0];
      },
      async updateCategory(venueId, categoryId, patch) {
        const existing = await pool_12.pool.query("select id from menu_categories where id = $1 and venue_id = $2", [categoryId, venueId]);
        if (!existing.rows[0])
          throw new errors_1.NotFoundError("Menu category");
        const fields = [];
        const values = [];
        let i = 1;
        if (patch.name !== void 0) {
          fields.push(`name = $${i++}`);
          values.push(patch.name.trim());
        }
        if (patch.sortOrder !== void 0) {
          fields.push(`sort_order = $${i++}`);
          values.push(patch.sortOrder);
        }
        if (patch.isActive !== void 0) {
          fields.push(`is_active = $${i++}`);
          values.push(patch.isActive);
        }
        if (fields.length === 0)
          return;
        values.push(categoryId);
        await pool_12.pool.query(`update menu_categories set ${fields.join(", ")} where id = $${i}`, values);
      },
      async deleteCategory(venueId, categoryId) {
        await pool_12.pool.query("delete from menu_categories where id = $1 and venue_id = $2", [categoryId, venueId]);
      },
      async createItem(venueId, categoryId, input) {
        if (!input.name.trim())
          throw new errors_1.ValidationError("An item name is required");
        const category = await pool_12.pool.query("select id from menu_categories where id = $1 and venue_id = $2", [categoryId, venueId]);
        if (!category.rows[0])
          throw new errors_1.NotFoundError("Menu category");
        const { rows } = await pool_12.pool.query(`insert into menu_items (venue_id, category_id, name, description, price_amount, currency, is_featured, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`, [
          venueId,
          categoryId,
          input.name.trim(),
          input.description ?? null,
          input.priceAmount ?? null,
          input.currency ?? "NGN",
          input.isFeatured ?? false,
          input.sortOrder ?? 0
        ]);
        return itemToDTO(rows[0]);
      },
      async updateItem(venueId, itemId, patch) {
        const existing = await pool_12.pool.query("select id from menu_items where id = $1 and venue_id = $2", [itemId, venueId]);
        if (!existing.rows[0])
          throw new errors_1.NotFoundError("Menu item");
        const fields = [];
        const values = [];
        let i = 1;
        const map = {
          name: patch.name?.trim(),
          description: patch.description,
          price_amount: patch.priceAmount,
          is_available: patch.isAvailable,
          is_featured: patch.isFeatured,
          sort_order: patch.sortOrder,
          image_path: patch.imagePath
        };
        for (const [col, val] of Object.entries(map)) {
          if (val !== void 0) {
            fields.push(`${col} = $${i++}`);
            values.push(val);
          }
        }
        if (fields.length > 0) {
          values.push(itemId);
          await pool_12.pool.query(`update menu_items set ${fields.join(", ")} where id = $${i}`, values);
        }
        const { rows } = await pool_12.pool.query("select * from menu_items where id = $1", [itemId]);
        return itemToDTO(rows[0]);
      },
      async deleteItem(venueId, itemId) {
        await pool_12.pool.query("delete from menu_items where id = $1 and venue_id = $2", [itemId, venueId]);
      }
    };
  }
});

