# Cloudflare Testnet Build Trigger Check

This documentation-only commit is intended to verify that the configured Cloudflare Workers Builds integration detects commits on the `feature/mec-bsc-testnet-integration-plan` branch.

No application code, Worker configuration, secrets, wallet settings, or payout controls are changed by this file.

The BSC Testnet payout setting must remain disabled (`TESTNET_PAYOUT_ENABLED=false`) during testing.
