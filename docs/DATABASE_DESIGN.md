# DATABASE DESIGN SPECIFICATION
## Smart Manufacturing ERP (Furniture Manufacturing Industry)

**Status:** IMPLEMENTED & VERIFIED  
**Database Engine:** PostgreSQL 15+ (with SQLite fallback for local test execution)  
**Schema Normalization:** 3NF-Oriented Relational Design  
**Total Application Tables:** 30  

---

## 1. Schema Conventions & Standards

- **Primary Keys:** Standard auto-incrementing `BIGINT` (`BigAutoField` / `BIGSERIAL`).
- **Monetary & Quantities:** All currency figures (`unit_cost`, `unit_price`, `subtotal`, `total_amount`, `paid_amount`, `credit_limit`) and physical inventories (`quantity_on_hand`, `quantity_reserved`, `quantity_ordered`, `quantity_received`, `quantity_consumed`, `quantity_produced`) use high-precision `DecimalField`. Money uses `(14, 2)` or `(12, 2)`; Stock quantities use `(12, 4)`.
- **Integrity Constraints:** Enforced at the relational engine level using SQL `CHECK` and `UNIQUE` constraints to guarantee data integrity regardless of client layer behavior.
- **Foreign Key Cascades:** Deletions on critical master entities (`Category`, `Product`, `Warehouse`, `Supplier`, `Customer`, `PurchaseOrder`, `SalesOrder`) use `ON DELETE RESTRICT` to protect auditability and historical ledger references. Only parent-child line item compositions (`PurchaseOrderItem`, `BOMItem`, `SalesOrderItem`, `DeliveryItem`, `StockAdjustmentItem`) use `ON DELETE CASCADE`.
- **Timestamps:** Standard `created_at` (`auto_now_add=True`) and `updated_at` (`auto_now=True`) fields are implemented on all audit and transaction entities.

---

## 2. Table Catalog by Domain Module

### Module A: Accounts (2 Tables)
1. **`accounts_employee`**: One-to-one extension of Django's built-in `auth_user` model. Holds organizational attributes including phone, department, and active status while relying on Django's built-in User, Groups, and Permissions for RBAC.
2. **`accounts_activitylog`**: Append-only system audit log capturing user ID, module name, action, target entity ID, IP address, user-agent, and JSON payload snapshot.

### Module B: Inventory (5 Tables)
3. **`inventory_category`**: Product categorization taxonomy (`name`, `code`, `description`).
4. **`inventory_product`**: Master catalog for raw materials, work-in-progress, and finished goods (`sku`, `name`, `type`, `unit_of_measure`, `minimum_stock_level`, `reorder_quantity`, `unit_cost`, `unit_price`).
5. **`inventory_warehouse`**: Physical plant storage facilities (`code`, `name`, `location`, `warehouse_type`).
6. **`inventory_stock`**: Current stock balance per product per warehouse (`quantity_on_hand`, `quantity_reserved`). Protected by `CHECK (quantity_on_hand >= 0)` and `CHECK (quantity_on_hand >= quantity_reserved)`.
7. **`inventory_stocktransaction`**: Immutable ledger of all physical movements (`transaction_reference`, `product`, `warehouse`, `transaction_type`, `direction`, `quantity`, `balance_after`, `reference_document_type`, `reference_document_id`).

### Module C: Procurement (6 Tables)
8. **`procurement_supplier`**: Raw material vendors (`code`, `name`, `contact_person`, `email`, `phone`, `address`, `tax_id`, `payment_terms_days`).
9. **`procurement_purchaseorder`**: Supplier purchase orders (`po_number`, `supplier`, `order_date`, `status`, `total_amount`, `created_by`, `approved_by`).
10. **`procurement_purchaseorderitem`**: Purchase order line items (`purchase_order`, `product`, `quantity_ordered`, `quantity_received`, `unit_price`, `subtotal`). Protected by `CHECK (quantity_received <= quantity_ordered)`.
11. **`procurement_goodsreceipt`**: Goods Receipt Notes (`grn_number`, `purchase_order`, `warehouse`, `receipt_date`, `status`, `received_by`).
12. **`procurement_goodsreceiptitem`**: Accepted and rejected physical intake quantities (`goods_receipt`, `po_item`, `product`, `quantity_accepted`, `quantity_rejected`).
13. **`procurement_supplierpayment`**: Disbursements to vendors (`payment_reference`, `purchase_order`, `supplier`, `payment_date`, `amount`, `payment_method`, `status`).

### Module D: Production (6 Tables)
14. **`production_billofmaterial`**: Product manufacturing recipes (`bom_code`, `product`, `version`, `is_active`, `notes`, `created_by`). Unique on `(product, version)`.
15. **`production_bomitem`**: Raw material components per 1 unit of product (`bom`, `raw_material`, `quantity_required`, `scrap_percentage`).
16. **`production_productionorder`**: Assembly work orders (`order_number`, `product`, `bom`, `target_quantity`, `produced_quantity`, `status`, `target_warehouse`).
17. **`production_materialconsumption`**: Raw materials deducted from stock for assembly (`production_order`, `product`, `warehouse`, `quantity_consumed`, `issued_by`, `issued_at`).
18. **`production_productionoutput`**: Batch output off the factory floor (`production_order`, `quantity_produced`, `batch_number`, `production_date`).
19. **`production_qualitycheck`**: Quality inspection results (`production_order`, `output_batch`, `quantity_inspected`, `quantity_passed`, `quantity_failed`, `result`).

### Module E: Sales (7 Tables)
20. **`sales_customer`**: Client accounts (`customer_code`, `name`, `email`, `phone`, `billing_address`, `shipping_address`, `credit_limit`).
21. **`sales_salesorder`**: Customer purchase orders (`so_number`, `customer`, `order_date`, `status`, `total_amount`).
22. **`sales_salesorderitem`**: Sales order line items (`sales_order`, `product`, `quantity_ordered`, `quantity_delivered`, `unit_price`, `discount_percentage`, `subtotal`). Protected by `CHECK (quantity_delivered <= quantity_ordered)`.
23. **`sales_delivery`**: Dispatch notes (`delivery_number`, `sales_order`, `dispatch_warehouse`, `delivery_date`, `status`, `dispatched_by`).
24. **`sales_deliveryitem`**: Items dispatched from finished stock (`delivery`, `so_item`, `quantity_delivered`).
25. **`sales_invoice`**: Accounts receivable invoices (`invoice_number`, `sales_order`, `customer`, `issue_date`, `due_date`, `subtotal`, `tax_amount`, `total_amount`, `paid_amount`, `payment_status`). Protected by `CHECK (paid_amount <= total_amount)`.
26. **`sales_payment`**: Customer payment collections (`payment_reference`, `invoice`, `customer`, `payment_date`, `amount`, `payment_method`).

### Module F: Finance and System (4 Tables)
27. **`finance_expense`**: Operational expenses (`voucher_number`, `category`, `amount`, `expense_date`, `description`, `recorded_by`).
28. **`finance_stockadjustment`**: Physical warehouse stock discrepancy headers (`adjustment_number`, `warehouse`, `reason`, `status`, `requested_by`, `approved_by`).
29. **`finance_stockadjustmentitem`**: Item count differences (`stock_adjustment`, `product`, `system_quantity`, `physical_quantity`, `difference_quantity`).
30. **`finance_notification`**: User alerts and operational notifications (`recipient`, `title`, `message`, `level`, `is_read`, `created_at`).

---

## 3. Verification & Test Coverage Summary

All constraints and relationships are tested in `backend/apps/*/tests.py` with 21 unit tests covering:
- Negative stock rejection (`chk_stock_qty_on_hand_non_negative`)
- Reserved quantity integrity (`chk_stock_qty_on_hand_gte_reserved`)
- Dispatched/Received versus Ordered ceiling validation
- Invoice payment ceiling (`paid_amount <= total_amount`)
- Cascade vs Restrict on delete policies across all modules

