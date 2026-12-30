# Security policy

Follow the [Foundation security policy](https://github.com/UOR-Foundation/.github/blob/main/SECURITY.md). Report privately through documented channels; never publish credentials, exploit details or private evidence. Preserve isolated untrusted app builds and BLAKE3 verification before mirror writes. Local private reporting availability, supported versions and incident delegation are unverified.

## Reporting

Report privately through the routes in the [Foundation security policy](https://github.com/UOR-Foundation/.github/blob/main/SECURITY.md); never place credentials or vulnerability details in public issues or pull requests.

## Response

The [Foundation security policy](https://github.com/UOR-Foundation/.github/blob/main/SECURITY.md) provides the response timelines, remediation and coordinated disclosure process. Preserve any existing repository-specific response obligations.

## Supported versions

Refer to existing authenticated, published release-support commitments where present. No additional supported version or patch promise is established by this structural alignment; unresolved local version commitments require owner resolution.

## Scanner fixture handling

The native scanner configuration recognizes only two exact, publicly documented AWS Signature Version 4 example values. All six matches in the imported Kappa source are within its Rust test module and use these fixed example values, not production credentials. No wildcard, path exclusion, or secret pattern is disabled. Preserve fixture semantics and review any additional finding independently. This exception does not authorize production use of example credentials.
