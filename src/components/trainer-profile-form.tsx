import { useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";

import { useContactStepUp } from "@/components/auth/step-up-fields";
import { CabinetModal, CabinetNotice } from "@/components/cabinet";
import { CabinetStepNav, CabinetSteps, stepShift } from "@/components/cabinet-steps";
import { DialogCloseButton } from "@/components/dialog-close";
import { TrainerCardFields, trainerCardSteps, trainerFilledSteps, type TrainerCardValues } from "@/components/trainer-card-fields";
import { addAdminTrainerCertificateFn, addAdminTrainerPhotoFn, removeAdminTrainerCertificateFn, removeAdminTrainerPhotoFn, reorderAdminTrainerPhotosFn, updateAdminTrainerCertificateFn } from "@/lib/admin/trainers";
import type { TrainerCertificate } from "@/lib/catalog/certificate-file";
import { confirmAccountPhoneCodeFn, confirmTrainerContactEmailCodeFn, requestAccountPhoneCodeFn, requestTrainerContactEmailCodeFn } from "@/lib/auth/functions";
import { authErrorMessage } from "@/lib/auth/errors";
import { reviewPlainText, reviewTextLength } from "@/lib/catalog/review-html";
import { isUnlistedTrainer } from "@/lib/catalog/unlisted-trainer";
import { NICK_SUPPORT_MAX, requestNickSupportFn, saveOwnTrainerProfileFn, type OwnTrainerProfile } from "@/lib/catalog/trainer-own";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";

export function TrainerProfileForm({ profile }: { profile: OwnTrainerProfile }) {
  const textOnly = isUnlistedTrainer(profile.slug);
  const router = useRouter();
  const save = useAuthServerFn(saveOwnTrainerProfileFn);
  const addPhoto = useAuthServerFn(addAdminTrainerPhotoFn);
  const removePhoto = useAuthServerFn(removeAdminTrainerPhotoFn);
  const reorderPhotos = useAuthServerFn(reorderAdminTrainerPhotosFn);
  const addCertificate = useAuthServerFn(addAdminTrainerCertificateFn);
  const updateCertificate = useAuthServerFn(updateAdminTrainerCertificateFn);
  const removeCertificate = useAuthServerFn(removeAdminTrainerCertificateFn);
  const requestPhone = useAuthServerFn(requestAccountPhoneCodeFn);
  const confirmPhone = useAuthServerFn(confirmAccountPhoneCodeFn);
  const requestContactEmail = useAuthServerFn(requestTrainerContactEmailCodeFn);
  const confirmContactEmail = useAuthServerFn(confirmTrainerContactEmailCodeFn);
  const requestNick = useAuthServerFn(requestNickSupportFn);
  const step = useContactStepUp();
  const [form, setForm] = useState(profile);
  const [pending, setPending] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const steps = trainerCardSteps({
    contacts: false,
    work: !textOnly,
    photosRequired: !textOnly,
    placesRequired: !textOnly,
  });
  const [cardStep, setCardStep] = useState(steps[0].id);
  const stepIndex = Math.max(0, steps.findIndex((item) => item.id === cardStep));
  const currentStep = steps[stepIndex]?.id ?? steps[0].id;

  function goStep(id: string) {
    if (!steps.some((item) => item.id === id)) return;
    setCardStep(id as (typeof steps)[number]["id"]);
  }

  useLayoutEffect(() => {
    const open = (id: string) => {
      if (!steps.some((item) => item.id === id)) return;
      flushSync(() => goStep(id));
    };
    const fromHash = () => open(window.location.hash.replace(/^#/, ""));
    const onSection = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (typeof id === "string") open(id);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    window.addEventListener("trenio-cabinet-section", onSection);
    return () => {
      window.removeEventListener("hashchange", fromHash);
      window.removeEventListener("trenio-cabinet-section", onSection);
    };
  }, [textOnly]);
  useEffect(() => {
    setForm((current) => ({
      ...current,
      headline: profile.headline,
      phone: profile.phone,
      phoneVerified: profile.phoneVerified,
      email: profile.email,
      emailVerified: profile.emailVerified,
      instagram: profile.instagram,
      telegram: profile.telegram,
      telegramVerified: profile.telegramVerified,
      slug: profile.slug,
      photos: profile.photos,
      certificates: profile.certificates,
    }));
  }, [profile.headline, profile.phone, profile.phoneVerified, profile.email, profile.emailVerified, profile.instagram, profile.telegram, profile.telegramVerified, profile.slug, profile.photos, profile.certificates]);
  const [bioInvalid, setBioInvalid] = useState(false);
  const [popup, setPopup] = useState<{ title: string; message: string } | null>(null);
  const media = form.slug
    ? {
        photos: {
          initial: form.photos,
          onUpload: async (image: string) => {
            const result = await addPhoto({ data: { slug: form.slug, image } }) as { photo: string };
            await router.invalidate();
            return result.photo;
          },
          onRemove: async (path: string) => {
            await removePhoto({ data: { slug: form.slug, path } });
            await router.invalidate();
          },
          onReorder: async (paths: string[]) => {
            await reorderPhotos({ data: { slug: form.slug, paths } });
            await router.invalidate();
          },
        },
        certificates: {
          initial: form.certificates,
          onUpload: async (file: { name: string; dataUrl: string }, caption: string) => {
            const result = await addCertificate({ data: { slug: form.slug, fileName: file.name, caption, dataUrl: file.dataUrl } }) as { certificate: TrainerCertificate };
            await router.invalidate();
            return result.certificate;
          },
          onCaption: async (path: string, caption: string) => {
            await updateCertificate({ data: { slug: form.slug, path, caption } });
            await router.invalidate();
          },
          onRemove: async (path: string) => {
            await removeCertificate({ data: { slug: form.slug, path } });
            await router.invalidate();
          },
        },
      }
    : null;

  return (
    <>
      <form
        className="cabinet-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!form.headline.trim()) {
            setPopup({ title: "Не получилось", message: "Укажите заголовок." });
            return;
          }
          if (!textOnly && form.sportSlugs.length < 1) {
            setPopup({ title: "Не получилось", message: "Выберите хотя бы один вид спорта." });
            return;
          }
          if (!textOnly && !form.city.trim()) {
            setPopup({ title: "Не получилось", message: "Выберите город." });
            return;
          }
          if (!reviewPlainText(form.bio)) {
            setBioInvalid(true);
            setPopup({ title: "Не получилось", message: "Напишите, как вас представить." });
            return;
          }
          setBioInvalid(false);
          setPending(true);
          const { avatarPath: _avatarPath, slug: _slug, certificates: _certificates, photos: _photos, phoneVerified: _phoneVerified, emailVerified: _emailVerified, telegramVerified: _telegramVerified, phone: _phone, offerAccepted: _offerAccepted, privacyAccepted: _privacyAccepted, firstName: _firstName, lastName: _lastName, pageStatus: _pageStatus, ...fields } = form;
          const liveHeadline = document.querySelector<HTMLInputElement>('#trainer-name input[name="headline"]')?.value;
          void save({ data: { ...fields, headline: liveHeadline ?? fields.headline, status: profile.status } })
            .then(async (result) => {
              const payload = result as { message: string };
              setPopup({ title: "Готово", message: payload.message });
              await router.invalidate();
            })
            .catch((err: unknown) => {
              const message = authErrorMessage(err);
              if (message) setPopup({ title: "Не получилось", message });
            })
            .finally(() => setPending(false));
        }}
      >
        <CabinetSteps
          steps={steps}
          current={currentStep}
          marked={trainerFilledSteps({
            photos: form.photos.length,
            certificates: form.certificates.length,
            values: form,
            phone: form.phone,
          })}
          onChange={goStep}
        />
        <TrainerCardFields
          nick={profile.slug}
          nickFirst
          self
          priceLabel="Сколько у меня стоит персональная тренировка, BYN?"
          textOnly={textOnly}
          values={form}
          bioInvalid={bioInvalid}
          telegramVerified={form.telegramVerified}
          onChange={(values: TrainerCardValues) => {
            if (reviewPlainText(values.bio)) setBioInvalid(false);
            setForm((current) => ({ ...current, ...values }));
          }}
          mode="full"
          section={currentStep}
          photos={media?.photos ?? null}
          certificates={media?.certificates ?? null}
          phone={{
            linked: true,
            value: form.phone,
            verified: form.phoneVerified,
            onRequest: async (phone) => {
              const stepUpToken = await step.token();
              const result = await requestPhone({ data: { phone, stepUpToken } });
              step.spend();
              return result as { message: string; already?: boolean; devCode?: string };
            },
            onConfirm: async (phone, code) => (await confirmPhone({ data: { phone, code } })) as { message: string },
            onVerified: () => {
              void router.invalidate();
            },
          }}
          onNickSupport={() => setSupportOpen(true)}
          leading={step.fields}
          emailConfirm={{
            verified: form.emailVerified,
            onRequest: async (email) => {
              const stepUpToken = await step.token();
              const result = await requestContactEmail({ data: { email, stepUpToken } });
              step.spend();
              return result as { message: string; already?: boolean; devCode?: string };
            },
            onConfirm: async (email, code) => (await confirmContactEmail({ data: { email, code } })) as { message: string },
            onVerified: () => {
              void router.invalidate();
            },
          }}
        />
        <CabinetStepNav
          onBack={stepIndex > 0 ? () => goStep(stepShift(steps, currentStep, -1)) : undefined}
          onNext={stepIndex < steps.length - 1 ? () => goStep(stepShift(steps, currentStep, 1)) : undefined}
        />
        <button className="cabinet-form__submit" type="submit" disabled={pending}>{pending ? "Сохранение…" : "Сохранить профиль"}</button>
      </form>
      {popup ? <CabinetNotice title={popup.title} message={popup.message} onClose={() => setPopup(null)} /> : null}
      {supportOpen ? (
        <NickSupportDialog
          nick={profile.slug}
          onSend={(request) => requestNick({ data: { request } }) as Promise<{ message: string }>}
          onClose={() => setSupportOpen(false)}
        />
      ) : null}
    </>
  );
}

function NickSupportDialog({
  nick,
  onSend,
  onClose,
}: {
  nick: string;
  onSend: (request: string) => Promise<{ message: string }>;
  onClose: () => void;
}) {
  const [request, setRequest] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  const length = reviewTextLength(request);
  const over = length > NICK_SUPPORT_MAX;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <CabinetModal onClick={onClose}>
      <div
        className="cabinet-modal__card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nick-support-title"
        onClick={(event) => event.stopPropagation()}
      >
        <DialogCloseButton onClick={onClose} />
        {sent ? (
          <>
            <h2 id="nick-support-title">Запрос отправлен</h2>
            <p>{sent}</p>
            <button type="button" onClick={onClose}>Закрыть</button>
          </>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const text = request.trim();
              if (!text || over) return;
              setPending(true);
              setError("");
              void onSend(text)
                .then((result) => setSent(result.message))
                .catch((err: unknown) => setError(authErrorMessage(err)))
                .finally(() => setPending(false));
            }}
          >
            <h2 id="nick-support-title">Смена ника</h2>
            <p>Сейчас адрес /trainers/{nick}. Напишите, какой ник нужен.</p>
            <label>
              <span>Запрос</span>
              <textarea
                value={request}
                onChange={(event) => setRequest(event.target.value)}
                maxLength={4000}
                required
                autoFocus
              />
            </label>
            <p className={over ? "cabinet-form__error" : "cabinet-note"}>{length}/{NICK_SUPPORT_MAX}</p>
            {error ? <p className="cabinet-form__error">{error}</p> : null}
            <div className="cabinet-modal__actions">
              <button type="submit" disabled={pending || !request.trim() || over}>{pending ? "Отправка…" : "Отправить"}</button>
              <button type="button" className="cabinet-form__ghost" onClick={onClose}>Закрыть</button>
            </div>
          </form>
        )}
      </div>
    </CabinetModal>
  );
}
