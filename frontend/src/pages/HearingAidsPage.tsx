import { BookMarked, Cpu, Ear, ExternalLink, Info, Layers, ListChecks, Mic, Tags, Volume2 } from 'lucide-react'
import {
  HearingAidDiagram,
  HearingAidStyleIllustration,
  type HearingAidStyle,
} from '../components/HearingAidIllustrations'
import hearingAidPair from '../assets/hearing-aids/hearing-both.jpeg'
import hearingAidSingle from '../assets/hearing-aids/hearing-aid.jpeg'
import { Card, CardHeader, PageIntro } from '../components/ui'

const HEARING_AID_PARTS = [
  { icon: Mic, name: 'Microphone', text: 'Picks up sound waves from the surroundings.' },
  { icon: Cpu, name: 'Processor / amplifier', text: 'Adjusts the sound to the wearer’s hearing needs.' },
  { icon: Volume2, name: 'Speaker (receiver)', text: 'Sends the processed sound into the ear.' },
]

const HEARING_AID_STYLES = [
  {
    name: 'Behind-the-Ear (BTE)',
    style: 'bte' as HearingAidStyle,
    text: 'Sits behind the outer ear and connects via a tube to an ear mold or dome. Durable, easy to handle, and works across mild to profound hearing loss.',
  },
  {
    name: 'Receiver-in-the-Ear / Canal (RITE / RIC)',
    style: 'ric' as HearingAidStyle,
    text: 'A small behind-the-ear body connected by a thin wire to a tiny speaker inside the ear canal. Discreet and widely used.',
  },
  {
    name: 'In-the-Ear (ITE)',
    style: 'ite' as HearingAidStyle,
    text: 'Fits inside the outer bowl of the ear in a custom shell. Easy to put in and typically suits mild to severe hearing loss.',
  },
  {
    name: 'In-the-Canal / Completely-in-the-Canal (ITC / CIC)',
    style: 'itc' as HearingAidStyle,
    text: 'Sits partly or deeply inside the ear canal for a more hidden look. The smaller size makes them harder to handle; usually best for mild to moderate hearing loss.',
  },
]

const HEARING_AID_USES = [
  'Following conversations more easily at home, at work, or in noisy restaurants.',
  'Hearing everyday cues like a doorbell, a phone ringing, or traffic.',
  'Listening to TV, music, or phone calls, often via Bluetooth streaming or volume adjustments, without turning household volume up too high.',
]

const RELATED_TERMS = [
  {
    name: 'Synonyms',
    text: 'Hearing amplifier; auditory prosthesis (formal/clinical).',
  },
  {
    name: 'Over-the-counter (OTC) hearing aids',
    text: 'Self-fit devices for adults with mild-to-moderate perceived hearing loss.',
  },
  {
    name: 'PSAPs',
    text: 'Personal sound amplification products. Not regulated as medical hearing aids.',
  },
  {
    name: 'Cochlear and bone-conduction implants',
    text: 'Surgically placed options for more severe or specific types of hearing loss.',
  },
]

const REFERENCES = [
  {
    title: 'Hearing Aids — Styles/Types & How They Work',
    publisher:
      'National Institute on Deafness and Other Communication Disorders (NIDCD), U.S. National Institutes of Health',
    url: 'https://www.nidcd.nih.gov/health/hearing-aids',
  },
  {
    title: 'OTC Hearing Aids: What You Should Know',
    publisher: 'U.S. Food and Drug Administration (FDA)',
    url: 'https://www.fda.gov/medical-devices/hearing-aids/otc-hearing-aids-what-you-should-know',
  },
]

const PHOTOS = [
  {
    src: hearingAidSingle,
    fit: 'object-contain bg-white',
    alt: 'A blue behind-the-ear hearing aid with a thin clear tube leading to a soft dome that sits in the ear canal.',
    caption:
      'A behind-the-ear style hearing aid. The body sits behind the ear, and a thin tube or wire leads to a soft dome in the ear canal.',
  },
  {
    src: hearingAidPair,
    fit: 'object-cover',
    alt: 'A pair of grey behind-the-ear hearing aids with clear tubes and domes; one has a red marker and the other a blue marker.',
    caption:
      'A pair, one for each ear. Red and blue markers commonly identify the right and left aid, the same colours this app uses for the right and left ear on audiograms.',
  },
]

export function HearingAidsPage() {
  return (
    <>
      <PageIntro eyebrow="Learn" title="Hearing aids">
        A hearing aid is a small electronic medical device worn in or behind the ear that makes sounds louder and
        clearer for people with hearing loss.
      </PageIntro>

      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {PHOTOS.map((photo) => (
            <figure key={photo.src} className="overflow-hidden rounded-xl border border-line bg-white shadow-card">
              <img
                src={photo.src}
                alt={photo.alt}
                className={`aspect-[3/2] w-full ${photo.fit}`}
                width={678}
                height={452}
                decoding="async"
              />
              <figcaption className="border-t border-line px-5 py-3 text-[13px] leading-relaxed text-navy-600">
                {photo.caption}
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="-mt-3 text-xs text-navy-500">
          Photos show example devices for illustration only. Any brand visible on a device is incidental and is not an
          endorsement or recommendation.
        </p>

        <p
          role="note"
          className="flex gap-2.5 rounded-xl border border-line bg-white p-4 text-[13px] leading-relaxed text-navy-600 shadow-card"
        >
          <Info className="mt-0.5 size-4 shrink-0 text-navy-500" aria-hidden />
          <span>
            General educational information, separate from the dataset and the model. This app does not model hearing
            aids, recommend a style, or estimate hearing-aid settings, and the dataset does not record whether
            participants used hearing aids. Whether a hearing aid, and which type, is suitable depends on an individual
            assessment by a qualified hearing-care professional.
          </span>
        </p>

        <Card>
          <CardHeader title="How it works" icon={<Ear className="size-4" />} />
          {/* Hidden on phones: too small to read there, and the step cards below carry the same content. */}
          <figure className="hidden border-b border-line px-5 py-5 sm:block">
            <div className="mx-auto max-w-3xl">
              <HearingAidDiagram />
            </div>
            <figcaption className="mt-2 text-center text-xs text-navy-500">
              Simplified illustration, not to scale and not a specific product.
            </figcaption>
          </figure>
          <ol className="grid grid-cols-1 gap-3 px-5 py-5 text-sm leading-relaxed sm:grid-cols-3">
            {HEARING_AID_PARTS.map(({ icon: Icon, name, text }, i) => (
              <li key={name} className="flex gap-3 rounded-lg border border-line p-4">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-ink">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span>
                  <span className="block text-xs font-medium text-navy-500">Step {i + 1}</span>
                  <span className="block font-semibold text-navy-900">{name}</span>
                  <span className="text-navy-600">{text}</span>
                </span>
              </li>
            ))}
          </ol>
        </Card>

        <Card>
          <CardHeader
            title="Common styles"
            icon={<Layers className="size-4" />}
            description="Simplified illustrations showing where each style sits; the device is shown in blue"
          />
          <ul className="grid grid-cols-1 gap-3 px-5 py-5 text-sm leading-relaxed md:grid-cols-2">
            {HEARING_AID_STYLES.map((style) => (
              <li key={style.name} className="flex gap-4 rounded-lg border border-line p-4">
                <div className="h-32 w-28 shrink-0 rounded-lg bg-canvas/60 p-1">
                  <HearingAidStyleIllustration
                    style={style.style}
                    label={`Illustration of a ${style.name} hearing aid on an ear`}
                  />
                </div>
                <div>
                  <h3 className="font-semibold text-navy-900">{style.name}</h3>
                  <p className="mt-1 text-navy-600">{style.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Everyday use" icon={<ListChecks className="size-4" />} />
            <ul className="space-y-2.5 px-5 py-5 text-sm leading-relaxed text-navy-700">
              {HEARING_AID_USES.map((item) => (
                <li key={item} className="flex gap-2.5">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-teal" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader
              title="Synonyms and related devices"
              icon={<Tags className="size-4" />}
              description="Related devices are not identical to hearing aids"
            />
            <dl className="divide-y divide-line px-5 text-sm leading-relaxed">
              {RELATED_TERMS.map((term) => (
                <div key={term.name} className="py-3">
                  <dt className="font-semibold text-navy-900">{term.name}</dt>
                  <dd className="mt-0.5 text-navy-600">{term.text}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="References and further reading"
            icon={<BookMarked className="size-4" />}
            description="External sites open in a new tab"
          />
          <ul className="divide-y divide-line px-5 text-sm">
            {REFERENCES.map((ref) => (
              <li key={ref.url} className="py-3">
                <a
                  href={ref.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-accent-ink hover:underline"
                >
                  {ref.title}
                  <ExternalLink className="size-3.5" aria-hidden />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
                <p className="mt-0.5 text-navy-600">{ref.publisher}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  )
}
