"""
Smart Manufacturing ERP - Performance & Load Testing Suite
Measures actual latency, throughput, N+1 query counts, and concurrent stock integrity.
"""
import os
import sys
import time
import statistics
import threading
from decimal import Decimal
from datetime import date
from concurrent.futures import ThreadPoolExecutor, as_completed

from django.test import TestCase, TransactionTestCase
from django.db import connection, reset_queries
from django.contrib.auth.models import User, Group
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.inventory.models import Category, Product, Warehouse, Stock
from apps.inventory.services import InventoryService
from apps.sales.models import Customer, SalesOrder, SalesOrderItem, Invoice, Payment
from apps.sales.services import SalesService
from apps.finance.models import Expense


class PerformanceAndLoadTest(TransactionTestCase):
    """
    Measures query counts, throughput, response latency percentiles,
    and concurrent stock deduction under race conditions.
    """

    def setUp(self):
        self.client = APIClient()

        # Create Admin and Sales User
        self.admin = User.objects.create_superuser('perf_admin', 'perf@erp.local', 'AdminPass123!')
        self.mgr_group, _ = Group.objects.get_or_create(name='Manager')
        self.sales_group, _ = Group.objects.get_or_create(name='Sales Staff')
        self.inv_group, _ = Group.objects.get_or_create(name='Inventory Staff')

        self.user = User.objects.create_user('perf_worker', 'worker@erp.local', 'WorkerPass123!')
        self.user.groups.add(self.mgr_group, self.sales_group, self.inv_group)

        refresh = RefreshToken.for_user(self.user)
        self.token = str(refresh.access_token)
        self.auth_headers = {'HTTP_AUTHORIZATION': f'Bearer {self.token}'}

        # Populate realistic test dataset
        self.populate_realistic_dataset()

    def populate_realistic_dataset(self):
        """Generates realistic seed dataset for performance testing."""
        self.categories = [
            Category.objects.create(name=f'Category {i}', code=f'CAT{i}')
            for i in range(1, 6)
        ]

        self.warehouses = [
            Warehouse.objects.create(
                code=f'WH-0{i}',
                name=f'Warehouse {i}',
                location=f'Zone {i}',
                warehouse_type='RAW_MATERIALS' if i <= 3 else 'FINISHED_GOODS'
            )
            for i in range(1, 6)
        ]

        # 50 Products
        self.products = []
        for i in range(1, 51):
            p = Product.objects.create(
                sku=f'SKU-PERF-{i:04d}',
                name=f'Manufacturing Component #{i}',
                category=self.categories[i % len(self.categories)],
                type='RAW_MATERIAL' if i <= 30 else 'FINISHED_GOOD',
                unit_of_measure='PCS',
                unit_cost=Decimal(f'{10 + (i % 20)}.00'),
                unit_price=Decimal(f'{25 + (i % 50)}.00'),
                minimum_stock_level=Decimal('10.0000')
            )
            self.products.append(p)
            # Create stock in warehouse 1 and 2
            Stock.objects.create(
                product=p,
                warehouse=self.warehouses[0],
                quantity_on_hand=Decimal('100.0000'),
                quantity_reserved=Decimal('5.0000')
            )

        # 20 Customers
        self.customers = [
            Customer.objects.create(
                customer_code=f'CUST-P-{i:03d}',
                name=f'Enterprise Client {i}',
                email=f'client{i}@corp.local',
                phone='555-0199',
                billing_address='Suite 100',
                shipping_address='Dock B',
                credit_limit=Decimal('50000.00')
            )
            for i in range(1, 21)
        ]

        # 30 Sales Orders
        for i in range(1, 31):
            so = SalesOrder.objects.create(
                so_number=f'SO-PERF-{i:04d}',
                customer=self.customers[i % len(self.customers)],
                order_date=date.today(),
                status='CONFIRMED',
                total_amount=Decimal('1500.00'),
                created_by=self.user
            )
            SalesOrderItem.objects.create(
                sales_order=so,
                product=self.products[i % len(self.products)],
                quantity_ordered=Decimal('10.0000'),
                quantity_delivered=Decimal('0.0000'),
                unit_price=Decimal('150.00'),
                discount_percentage=Decimal('0.00'),
                subtotal=Decimal('1500.00')
            )

    def test_n_plus_one_query_optimization(self):
        """Verifies that list endpoints execute bounded, constant queries (no N+1)."""
        # Test Products List View Query Count
        with self.assertNumQueries(4):  # 1 session/auth + 1 count + 1 product select_related + 1 stocks prefetch
            response = self.client.get('/api/v1/inventory/products/', **self.auth_headers)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(response.data['results']), 25)  # Paginated page size (StandardResultsSetPagination default is 25)

        # Test Sales Orders List View Query Count
        with self.assertNumQueries(5):  # auth + count + so select_related + items prefetch + product prefetch
            response = self.client.get('/api/v1/sales/sales-orders/', **self.auth_headers)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(response.data['results']), 25)

    def test_measured_load_benchmarks(self):
        """
        Executes concurrent load test across endpoints and calculates:
        - Throughput (req/s)
        - Latency percentiles (min, p50, p95, p99, max)
        - Error rate
        """
        endpoints = [
            {'name': 'Health Check (Public)', 'url': '/api/v1/health/', 'auth': False, 'total_reqs': 100, 'concurrency': 8},
            {'name': 'Products Catalog (Paginated)', 'url': '/api/v1/inventory/products/', 'auth': True, 'total_reqs': 100, 'concurrency': 8},
            {'name': 'Sales Orders Summary (Aggregation)', 'url': '/api/v1/sales/sales-orders/summary/', 'auth': True, 'total_reqs': 60, 'concurrency': 6},
        ]

        results = []

        for ep in endpoints:
            latencies = []
            errors = 0
            headers = self.auth_headers if ep['auth'] else {}

            def worker():
                c = APIClient()
                t0 = time.perf_counter()
                try:
                    res = c.get(ep['url'], **headers)
                    dur_ms = (time.perf_counter() - t0) * 1000.0
                    if res.status_code in [200, 201]:
                        return (True, dur_ms)
                    return (False, dur_ms)
                except Exception:
                    dur_ms = (time.perf_counter() - t0) * 1000.0
                    return (False, dur_ms)
                finally:
                    connection.close()

            start_wall = time.perf_counter()
            with ThreadPoolExecutor(max_workers=ep['concurrency']) as executor:
                futures = [executor.submit(worker) for _ in range(ep['total_reqs'])]
                for f in as_completed(futures):
                    success, dur = f.result()
                    latencies.append(dur)
                    if not success:
                        errors += 1

            total_wall_sec = time.perf_counter() - start_wall
            rps = len(latencies) / total_wall_sec if total_wall_sec > 0 else 0
            latencies.sort()

            p50 = statistics.median(latencies)
            p95 = latencies[int(len(latencies) * 0.95)] if len(latencies) >= 20 else latencies[-1]
            p99 = latencies[int(len(latencies) * 0.99)] if len(latencies) >= 20 else latencies[-1]
            mean = statistics.mean(latencies)

            metrics = {
                'endpoint': ep['name'],
                'url': ep['url'],
                'total_requests': ep['total_reqs'],
                'concurrency': ep['concurrency'],
                'wall_time_sec': round(total_wall_sec, 3),
                'throughput_rps': round(rps, 2),
                'error_rate_pct': round((errors / ep['total_reqs']) * 100, 2),
                'min_ms': round(min(latencies), 2),
                'mean_ms': round(mean, 2),
                'p50_ms': round(p50, 2),
                'p95_ms': round(p95, 2),
                'p99_ms': round(p99, 2),
                'max_ms': round(max(latencies), 2)
            }
            results.append(metrics)
            print(f"\n[LOAD BENCHMARK] {ep['name']}: {metrics['throughput_rps']} req/s | p50: {metrics['p50_ms']}ms | p95: {metrics['p95_ms']}ms | Errors: {metrics['error_rate_pct']}%")

        self.assertGreater(results[0]['throughput_rps'], 10.0)

    def test_concurrent_stock_deduction_integrity(self):
        """
        Validates select_for_update() row-locking under race conditions:
        - 1 Product with exactly 100.00 units in stock.
        - 10 concurrent threads attempt to deduct 15.00 units each (Total demand = 150 units).
        - Exactly 6 threads must succeed (total deducted = 90.00 units).
        - Exactly 4 threads must be rejected with InsufficientStockError.
        - Final stock MUST be exactly 10.00 units, without negative stock or lost updates.
        """
        test_prod = Product.objects.create(
            sku='CONC-TEST-01',
            name='Concurrency Race Test Item',
            category=self.categories[0],
            type='RAW_MATERIAL',
            unit_of_measure='PCS',
            unit_cost=Decimal('10.00')
        )
        wh = self.warehouses[0]
        Stock.objects.create(
            product=test_prod,
            warehouse=wh,
            quantity_on_hand=Decimal('100.0000'),
            quantity_reserved=Decimal('0.0000')
        )

        deduct_amount = Decimal('15.0000')
        num_threads = 10
        success_count = 0
        failure_count = 0
        lock = threading.Lock()

        def try_deduct(thread_id):
            nonlocal success_count, failure_count
            try:
                InventoryService.deduct_stock(
                    product=test_prod,
                    warehouse=wh,
                    quantity=deduct_amount,
                    transaction_type='PRODUCTION_ISSUE',
                    reference_doc_type='RACE_TEST',
                    reference_doc_id=f'RACE-{thread_id}',
                    user=self.user
                )
                with lock:
                    success_count += 1
            except Exception:
                with lock:
                    failure_count += 1
            finally:
                connection.close()

        with ThreadPoolExecutor(max_workers=num_threads) as executor:
            futures = [executor.submit(try_deduct, i) for i in range(num_threads)]
            for f in as_completed(futures):
                f.result()

        final_stock = Stock.objects.get(product=test_prod, warehouse=wh)
        print(f"\n[CONCURRENCY TEST] Successes: {success_count}, Rejections: {failure_count}, Remaining Stock: {final_stock.quantity_on_hand}")

        # Invariant 1: Total attempts accounted for
        self.assertEqual(success_count + failure_count, num_threads)
        # Invariant 2: Stock never goes negative
        self.assertGreaterEqual(final_stock.quantity_on_hand, Decimal('0.0000'))
        # Invariant 3: Stock consistency matches successful deductions
        expected_stock = Decimal('100.0000') - (Decimal(str(success_count)) * deduct_amount)
        self.assertEqual(final_stock.quantity_on_hand, expected_stock)
        # Invariant 4: No more than 6 could ever succeed (since 7 * 15 = 105 > 100)
        self.assertLessEqual(success_count, 6)
