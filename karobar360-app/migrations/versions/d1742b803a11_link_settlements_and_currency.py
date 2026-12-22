"""Link settlements to source records and set shop currency."""

from alembic import op
import sqlalchemy as sa


revision = "d1742b803a11"
down_revision = "87cf20555293"
branch_labels = None
depends_on = None


def upgrade():
    connection = op.get_bind()
    inspector = sa.inspect(connection)
    shop_columns = {item["name"] for item in inspector.get_columns("shops")}
    if "currency" not in shop_columns:
        op.add_column(
            "shops",
            sa.Column("currency", sa.String(length=3), nullable=False, server_default="NPR"),
        )

    ensure_relationship("purchases", "supplier_id", "suppliers")
    ensure_relationship("udhaar_customers", "sale_id", "sales")


def ensure_relationship(table, column, target_table):
    connection = op.get_bind()
    inspector = sa.inspect(connection)
    columns = {item["name"] for item in inspector.get_columns(table)}
    foreign_keys = inspector.get_foreign_keys(table)
    has_fk = any(
        fk.get("constrained_columns") == [column]
        and fk.get("referred_table") == target_table
        for fk in foreign_keys
    )
    needs_column = column not in columns
    if not needs_column and has_fk:
        return

    recreate = "always" if connection.dialect.name == "sqlite" else "auto"
    with op.batch_alter_table(table, recreate=recreate) as batch:
        if needs_column:
            batch.add_column(sa.Column(column, sa.Integer(), nullable=True))
        if not has_fk:
            batch.create_foreign_key(
                f"fk_{table}_{column}",
                target_table,
                [column],
                ["id"],
            )


def downgrade():
    raise RuntimeError("Settlement links and currency data are retained; restore a database backup instead.")
