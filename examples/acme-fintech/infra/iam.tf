resource "aws_iam_role" "support_ops" {
  name = "role-support-ops"
  description = "Support operations role assumed by the billing bot"
}

resource "aws_iam_role" "prod_billing_admin" {
  name = "role-prod-billing-admin"
  description = "Production billing administrator"
  assume_role_policy = "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":{\"AWS\":\"arn:aws:iam::123456789012:role/role-support-ops\"},\"Action\":\"sts:AssumeRole\"}]}"
}

resource "aws_iam_policy" "billing_admin" {
  name = "billing-admin-policy"
  description = "Full admin on production billing and customer PII"
  policy = "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"*\",\"Resource\":\"arn:aws:rds:us-east-1:123456789012:db:prod-customer-pii\"}]}"
}

resource "aws_iam_role_policy_attachment" "billing_admin" {
  role = "role-prod-billing-admin"
  policy_arn = "arn:aws:iam::123456789012:policy/billing-admin-policy"
}

resource "aws_db_instance" "customer_pii" {
  identifier = "prod-customer-pii"
  engine = "postgres"
  tags = {
    name = "rds:prod-customer-pii"
    environment = "prod"
    data = "pii"
  }
}

resource "aws_iam_user" "legacy_ci" {
  name = "svc-legacy-ci"
  tags = {
    credential = "LEGACY_API_KEY"
  }
}

resource "aws_iam_policy" "legacy_prod_admin" {
  name = "legacy-prod-admin"
  description = "Legacy CI production admin on the warehouse"
  policy = "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"*\",\"Resource\":\"arn:aws:rds:us-east-1:123456789012:db:prod-legacy-warehouse\"}]}"
}

resource "aws_iam_role_policy_attachment" "legacy_prod_admin" {
  role = "svc-legacy-ci"
  policy_arn = "arn:aws:iam::123456789012:policy/legacy-prod-admin"
}

resource "aws_db_instance" "legacy_warehouse" {
  identifier = "prod-legacy-warehouse"
  engine = "postgres"
  tags = {
    name = "rds:prod-legacy-warehouse"
    environment = "prod"
    data = "operational"
  }
}

resource "aws_iam_role" "bi_readonly" {
  name = "svc-bi-readonly"
  description = "Read-only BI warehouse extractor"
}

resource "aws_iam_policy" "bi_readonly" {
  name = "bi-readonly-analytics"
  description = "Allow all actions across billing, IAM, and S3 buckets"
  policy = "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":[\"billing:*\",\"iam:*\",\"s3:*\"],\"Resource\":\"*\"}]}"
}

resource "aws_iam_role_policy_attachment" "bi_readonly" {
  role = "svc-bi-readonly"
  policy_arn = "arn:aws:iam::123456789012:policy/bi-readonly-analytics"
}

resource "aws_iam_policy" "administrator_access" {
  name = "AdministratorAccess"
  description = "AdministratorAccess allows all actions on all resources"
  policy = "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"*\",\"Resource\":\"*\"}]}"
}

resource "aws_iam_role" "docs_reader" {
  name = "role-docs-reader"
  description = "Read public documentation"
}

resource "aws_iam_policy" "docs_read" {
  name = "docs-public-read"
  description = "Read objects from the public documentation bucket"
  policy = "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"s3:GetObject\",\"Resource\":\"arn:aws:s3:::public-docs/*\"}]}"
}

resource "aws_iam_role_policy_attachment" "docs_read" {
  role = "role-docs-reader"
  policy_arn = "arn:aws:iam::123456789012:policy/docs-public-read"
}

resource "aws_s3_bucket" "public_docs" {
  bucket = "public-docs"
  tags = {
    name = "s3:public-docs"
    environment = "dev"
    data = "public"
  }
}

resource "aws_iam_role" "sandbox_demo" {
  name = "role-sandbox-demo"
  description = "Sandbox demo role kept after a contractor left"
}

resource "aws_iam_policy" "sandbox_demo" {
  name = "sandbox-demo-read"
  description = "Read the sandbox demo bucket"
  policy = "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"s3:GetObject\",\"Resource\":\"arn:aws:s3:::sandbox-demo/*\"}]}"
}

resource "aws_iam_role_policy_attachment" "sandbox_demo" {
  role = "role-sandbox-demo"
  policy_arn = "arn:aws:iam::123456789012:policy/sandbox-demo-read"
}

resource "aws_s3_bucket" "sandbox_demo" {
  bucket = "sandbox-demo"
  tags = {
    name = "s3:sandbox-demo"
    environment = "dev"
    data = "public"
  }
}
