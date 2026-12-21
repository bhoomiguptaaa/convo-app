"""
Tenancy default constants kept for legacy backward compatibility.

Production multi-tenant routes resolve tenants via ShopContext in
app.tenancy.context rather than relying on default IDs.
"""

DEFAULT_SHOP_ID: int = 1
DEFAULT_SHOP_NAME: str = "Your Shop Name"
