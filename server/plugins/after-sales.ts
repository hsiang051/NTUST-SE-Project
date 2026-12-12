import { getAfterSales } from '../modules/after-sales/after-sales.runtime'
import { registerEvidenceSignedUrlResolver } from '../modules/shared-infra/container'

export default defineNitroPlugin(() => {
  registerEvidenceSignedUrlResolver(event => ({
    async getEvidenceSignedUrl(actor, disputeId, path) {
      const { disputes } = await getAfterSales(event)
      return disputes.getEvidenceSignedUrl(actor, disputeId, path)
    },
  }))
})
