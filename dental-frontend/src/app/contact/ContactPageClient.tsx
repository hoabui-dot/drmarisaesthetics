'use client'

import { useRef } from 'react'
import { ContactHeroSection } from '@/src/components/blocks/ContactHeroSection'
import { ContactConsultationSection } from '@/src/components/blocks/ContactConsultationSection'
import { ContactClinicLocationSection, type ContactHospitalLocation, type ContactMapSettings } from '@/src/components/blocks/ContactClinicLocationSection'
import { ContactExpectationSection } from '@/src/components/blocks/ContactExpectationSection'
import { ContactFaqSection } from '@/src/components/blocks/ContactFaqSection'
import type { ContactPageContent } from '@/src/lib/api/queries'
import type { ServiceOption } from '@/src/components/blocks/ContactConsultationSection'
import { useLazySectionMotion } from '@/src/hooks/useLazySectionMotion'

const referenceConsultationImage = 'https://lh3.googleusercontent.com/aida-public/AB6AXuBv4QMbPrkqG2aQ0lh3niXL3DrE3lV-66wyWK1lkJzf8jRos1VVmG5v9eCDbgbQns7JGmp4NN1fVExc890phtmTH9BsHXbgroS_68_aX8oRZE4RF-4nLI_vuj2haRZFgvRoizqHbmA8gJPC1umUy9r5_PpJuxr7wHJn_58yOr2MypPuq1muRN4ujFcK-_0M8IDMVPxU6KBoBwt0D3_KeXJcQPKVZKki28T8J8ySldfYExiIcbOw3CvHxQ'

const staticContactContent: any = {
  blocks: [
    { id: 'contact-hero', __component: 'contact.hero', data: { title: 'Start With a Conversation About Your Case', subtitle: 'PRIVATE CONSULTATION · HO CHI MINH CITY', description: 'Considering cosmetic surgery abroad often begins with questions, not decisions. Contact DR. MARIS AESTHETICS to discuss your concerns, previous procedures and surgical goals before planning your next step.', heroImageUrl: referenceConsultationImage } },
    { id: 'contact-consultation', __component: 'contact.consultation-section', data: { formTitle: 'Request a Consultation', formIntro: 'Please fill out the form below and our patient coordinator will contact you within 24 hours to schedule your private consultation.', serviceOptions: [{ label: 'Rhinoplasty', value: 'rhinoplasty' }, { label: 'Revision Surgery', value: 'revision-surgery' }, { label: 'Facial Contouring', value: 'facial-contouring' }, { label: 'Breast Surgery', value: 'breast-surgery' }], privacyPolicyLabel: 'Privacy Policy', submitLabel: 'Send Request', infoTitle: 'Contact Information', infoDescription: 'Our international patient coordinator will guide you through the next step.', advisorTitle: 'International Patient Coordination', advisorDescription: 'Private, direct and medically focused communication before you travel.', advisorImage: referenceConsultationImage, contacts: [], trustTitle: 'Hospital-Based Care', trustDescription: 'Every surgical plan is assessed with safety, anatomy and recovery in mind.' } },
    { id: 'contact-location', __component: 'contact.map-section', data: { title: 'Visit DR. MARIS AESTHETICS', benefits: [{ icon: 'location', text: 'Hospital-based surgical facility' }, { icon: 'landmark', text: 'International patient support' }, { icon: 'parking', text: 'Convenient city access' }], directionsLabel: 'Get Directions' } },
    { id: 'contact-expectation', __component: 'contact.expectation', data: { title: 'What to Expect', items: [{ step: '01', title: 'Send Your Request', description: 'Fill out our detailed form to help us understand your unique aesthetic goals and concerns.' }, { step: '02', title: 'Speak With Our Team', description: 'Our patient coordinator will contact you to review your request and arrange an appointment.' }, { step: '03', title: 'Meet Your Doctor', description: 'Enjoy a comprehensive, private consultation with our medical specialists to design your roadmap.' }] } },
    { id: 'contact-faq', __component: 'contact.faq', data: { title: 'Frequently Asked Questions', questions: [{ question: 'Is there a fee for the initial consultation?', answer: "Yes, we charge a nominal fee for the specialist's time, which is fully credited toward any treatment you choose to proceed with." }, { question: 'How soon can I get an appointment?', answer: 'Typically, we can accommodate new patient consultations within 3–5 business days depending on physician availability.' }, { question: 'Do you offer virtual consultations?', answer: 'For international patients or initial assessments, we offer secure video consultations via our patient portal.' }, { question: 'How should I prepare for my consultation?', answer: 'Please bring a list of your current medications and any medical history relevant to your visit.' }] } },
  ],
}

function normalizePhoneHref(value: string) {
  const normalized = value.replace(/[^\d+]/g, '')
  return normalized ? `tel:${normalized}` : undefined
}

function resolveGlobalContacts(settings?: ContactMapSettings) {
  if (!settings) return []

  const configured = (settings.contactMethods || []).filter((method) =>
    method.label?.trim() && /^(https?:|mailto:|tel:)/i.test(method.href?.trim() || ''),
  )
  if (configured.length) {
    return configured.map((method) => {
      const href = method.href.trim()
      const value = href.replace(/^(mailto:|tel:)/i, '').replace(/^https?:\/\/(?:wa\.me|api\.whatsapp\.com)\//i, '').replace(/[?&].*$/, '')
      return { type: method.type || 'contact', label: method.label.trim(), value, href }
    })
  }
  return settings.phonePrimary?.trim()
    ? [{ type: 'phone', label: 'Phone', value: settings.phonePrimary.trim(), href: normalizePhoneHref(settings.phonePrimary) }]
    : []
}

function resolveGlobalLocations(settings?: ContactMapSettings) {
  if (!settings) return []
  const facilityOrder: Record<string, number> = { HIU: 0, CIH: 1 }
  return [...(settings.hospitalLocations || [])]
    .filter((location) => location.name.trim() && location.address.trim())
    .sort((a, b) => (facilityOrder[a.locationKey] ?? 2) - (facilityOrder[b.locationKey] ?? 2))
    .map((location) => ({
      label: location.name,
      address: location.address,
      latitude: location.latitude,
      longitude: location.longitude,
      mapsPlaceUrl: location.mapsPlaceUrl,
    }))
}

export default function ContactPageClient({ content, serviceOptions = [], hospitals = [], websiteSettings }: { content?: ContactPageContent; serviceOptions?: ServiceOption[]; hospitals?: ContactHospitalLocation[]; websiteSettings?: ContactMapSettings }) {
  const pageRef = useRef<HTMLElement>(null)
  useLazySectionMotion(pageRef)
  const globalContacts = resolveGlobalContacts(websiteSettings)
  const globalLocations = resolveGlobalLocations(websiteSettings)
  const sourceContent = content?.blocks?.length ? content : staticContactContent
  const resolvedContent = {
    ...sourceContent,
    blocks: sourceContent.blocks.map((block: any) => block.__component === 'contact.consultation-section'
      ? { ...block, data: { ...block.data, contacts: globalContacts, locations: globalLocations, serviceOptions: serviceOptions.length ? serviceOptions : block.data.serviceOptions } }
      : block),
  }
  return (
    <main ref={pageRef} className="contact-page min-h-screen selection:bg-slate-200 selection:text-slate-900">
      {resolvedContent.blocks?.map((block: any) => {
        if (block.__component === 'contact.hero') {
          return <ContactHeroSection key={block.id} data={block.data} />
        }

        if (block.__component === 'contact.consultation-section') {
          return <ContactConsultationSection key={block.id} data={block.data} />
        }

        if (block.__component === 'contact.map-section') {
          return <ContactClinicLocationSection key={block.id} data={block.data} hospitals={hospitals} websiteSettings={websiteSettings} />
        }

        if (block.__component === 'contact.expectation') return <ContactExpectationSection key={block.id} data={block.data} />
        if (block.__component === 'contact.faq') return <ContactFaqSection key={block.id} data={block.data} />

        return null
      })}
    </main>
  )
}
