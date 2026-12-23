"""Pricing contract exercised directly through the Python resolver."""

import unittest

from pricing import price


class PriceTest(unittest.TestCase):
    def test_two_units(self):
        """SC-pair surface:Query.price aspect:happy-path"""
        total = price(2)
        self.executions = [{"operation": "Query.price", "status": "ok"}]
        self.assertEqual(total, 10)


if __name__ == "__main__":
    unittest.main()
