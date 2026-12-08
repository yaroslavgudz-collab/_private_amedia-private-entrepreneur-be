import TestKit from '@diia-inhouse/test'

import { PrivateEntrepreneurServicePublicClient } from '#generated/index.js'

export interface TestDeps {
    testKit: TestKit
    privateEntrepreneurServiceClient: PrivateEntrepreneurServicePublicClient
}
