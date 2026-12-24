package com.shopverse.user.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

@Component
public class OtpDelivery {
    public enum Channel {
        EMAIL,
        SMS
    }

    public record Message(Channel channel, String recipient, String code) {
        @Override
        public String toString() {
            return "ShopVerse OTP message (" + channel + ")";
        }
    }

    private static final Logger log = LoggerFactory.getLogger(OtpDelivery.class);

    private final String resendFrom;
    private final String brevoFrom;
    private final String smsFrom;
    private final String twilioSid;
    private final String twoFactorKey;
    private final String twoFactorTemplate;
    private final boolean emailAvailable;
    private final boolean brevoAvailable;
    private final boolean smsAvailable;
    private final boolean twoFactorAvailable;
    private final boolean messageCentralAvailable;
    private final boolean demoMode;
    private final RestClient email;
    private final RestClient brevo;
    private final RestClient sms;
    private final RestClient twoFactor;
    private final RestClient messageCentral;
    private final ThreadPoolExecutor executor = new ThreadPoolExecutor(
            1,
            2,
            60,
            TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(32),
            Thread.ofVirtual().name("shopverse-otp-", 0).factory());

    public OtpDelivery(
            @Value("${SHOPVERSE_RESEND_API_KEY:}") String resendKey,
            @Value("${SHOPVERSE_OTP_EMAIL_FROM:}") String resendFrom,
            @Value("${SHOPVERSE_BREVO_API_KEY:}") String brevoKey,
            @Value("${SHOPVERSE_BREVO_EMAIL_FROM:}") String brevoFrom,
            @Value("${SHOPVERSE_TWILIO_ACCOUNT_SID:}") String twilioSid,
            @Value("${SHOPVERSE_TWILIO_AUTH_TOKEN:}") String twilioToken,
            @Value("${SHOPVERSE_TWILIO_SMS_FROM:}") String smsFrom,
            @Value("${SHOPVERSE_2FACTOR_API_KEY:}") String twoFactorKey,
            @Value("${SHOPVERSE_2FACTOR_TEMPLATE:}") String twoFactorTemplate,
            @Value("${SHOPVERSE_MESSAGE_CENTRAL_AUTH_TOKEN:}") String messageCentralToken,
            @Value("${SHOPVERSE_OTP_DEMO:false}") boolean demoMode,
            @Value("${server.address:}") String serverAddress,
            Environment environment) {
        if (demoMode
                && (!environment.acceptsProfiles(Profiles.of("dev & !prod & !production"))
                        || !("127.0.0.1".equals(serverAddress) || "::1".equals(serverAddress)))) {
            throw new IllegalStateException("OTP demo mode requires the dev profile and a loopback server address.");
        }
        this.demoMode = demoMode;
        this.resendFrom = resendFrom;
        this.brevoFrom = brevoFrom;
        this.smsFrom = smsFrom;
        this.twilioSid = twilioSid;
        this.twoFactorKey = twoFactorKey;
        this.twoFactorTemplate = twoFactorTemplate.trim();
        emailAvailable = !resendKey.isBlank() && !resendFrom.isBlank();
        brevoAvailable = !brevoKey.isBlank() && !brevoFrom.isBlank();
        smsAvailable = !twilioSid.isBlank() && !twilioToken.isBlank() && !smsFrom.isBlank();
        twoFactorAvailable = !twoFactorKey.isBlank();
        messageCentralAvailable = !messageCentralToken.isBlank();
        var factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build());
        factory.setReadTimeout(Duration.ofSeconds(8));
        email = RestClient.builder()
                .baseUrl("https://api.resend.com")
                .requestFactory(factory)
                .defaultHeaders(headers -> {
                    if (emailAvailable) headers.setBearerAuth(resendKey);
                })
                .build();
        brevo = RestClient.builder()
                .baseUrl("https://api.brevo.com")
                .requestFactory(factory)
                .defaultHeaders(headers -> {
                    if (brevoAvailable) headers.set("api-key", brevoKey);
                })
                .build();
        sms = RestClient.builder()
                .baseUrl("https://api.twilio.com")
                .requestFactory(factory)
                .defaultHeaders(headers -> {
                    if (smsAvailable) headers.setBasicAuth(twilioSid, twilioToken);
                })
                .build();
        twoFactor = RestClient.builder()
                .baseUrl("https://2factor.in")
                .requestFactory(factory)
                .build();
        messageCentral = RestClient.builder()
                .baseUrl("https://cpaas.messagecentral.com")
                .requestFactory(factory)
                .defaultHeader("authToken", messageCentralToken)
                .build();
    }

    public boolean available(Channel channel) {
        return demoMode
                || (channel == Channel.EMAIL
                        ? brevoAvailable || emailAvailable
                        : messageCentralAvailable || twoFactorAvailable || smsAvailable);
    }

    public boolean usesMessageCentral(Channel channel) {
        return !demoMode && channel == Channel.SMS && messageCentralAvailable;
    }

    public String startMessageCentralVerification(String recipient) {
        try {
            var response = messageCentral
                    .post()
                    .uri(
                            "/verification/v3/send?countryCode=91&flowType=SMS&mobileNumber={mobile}&otpLength=6",
                            recipient.substring(3))
                    .retrieve()
                    .body(MessageCentralResponse.class);
            if (response != null
                    && response.responseCode() == 200
                    && response.data() != null
                    && response.data().verificationId() != null
                    && !response.data().verificationId().isBlank()) {
                return response.data().verificationId();
            }
        } catch (RestClientException exception) {
            log.warn("Message Central SMS request failed");
        }
        throw new ResponseStatusException(
                HttpStatus.SERVICE_UNAVAILABLE, "SMS could not be sent. Please try again later.");
    }

    public boolean verifyMessageCentralCode(String verificationId, String code) {
        if (!messageCentralAvailable) return false;
        try {
            var response = messageCentral
                    .get()
                    .uri("/verification/v3/validateOtp?verificationId={id}&code={code}", verificationId, code)
                    .retrieve()
                    .body(MessageCentralResponse.class);
            return response != null
                    && response.responseCode() == 200
                    && response.data() != null
                    && "VERIFICATION_COMPLETED".equals(response.data().verificationStatus());
        } catch (RestClientException exception) {
            log.warn("Message Central SMS verification failed");
            return false;
        }
    }

    public boolean isDemoMode() {
        return demoMode;
    }

    @TransactionalEventListener
    public void deliverAfterCommit(Message message) {
        try {
            executor.execute(() -> {
                try {
                    deliver(message);
                } catch (ResponseStatusException ex) {
                    log.warn("ShopVerse OTP delivery failed on channel {}", message.channel());
                }
            });
        } catch (RejectedExecutionException exception) {
            log.warn("OTP delivery queue is full or unavailable");
        }
    }

    @jakarta.annotation.PreDestroy
    void stop() {
        executor.shutdownNow();
    }

    public void deliver(Message message) {
        String text = "Your ShopVerse verification code is " + message.code()
                + ". It expires in 10 minutes. If you did not request this code, ignore this message.";
        try {
            if (message.channel() == Channel.EMAIL) {
                if (brevoAvailable) {
                    brevo.post()
                            .uri("/v3/smtp/email")
                            .contentType(MediaType.APPLICATION_JSON)
                            .body(Map.of(
                                    "sender",
                                    Map.of("name", "ShopVerse", "email", brevoFrom),
                                    "to",
                                    List.of(Map.of("email", message.recipient())),
                                    "subject",
                                    "ShopVerse verification code",
                                    "textContent",
                                    text))
                            .retrieve()
                            .toBodilessEntity();
                } else
                    email.post()
                            .uri("/emails")
                            .contentType(MediaType.APPLICATION_JSON)
                            .body(Map.of(
                                    "from",
                                    resendFrom,
                                    "to",
                                    List.of(message.recipient()),
                                    "subject",
                                    "ShopVerse verification code",
                                    "text",
                                    text))
                            .retrieve()
                            .toBodilessEntity();
            } else if (twoFactorAvailable) {
                var request = twoFactor.post();
                var delivery = twoFactorTemplate.isEmpty()
                        ? request.uri(
                                "/API/V1/{key}/SMS/{mobile}/{code}", twoFactorKey, message.recipient(), message.code())
                        : request.uri(
                                "/API/V1/{key}/SMS/{mobile}/{code}/{template}",
                                twoFactorKey,
                                message.recipient(),
                                message.code(),
                                twoFactorTemplate);
                var response = delivery.retrieve().body(TwoFactorResponse.class);
                if (response == null || !"Success".equalsIgnoreCase(response.status())) {
                    throw new ResponseStatusException(
                            HttpStatus.SERVICE_UNAVAILABLE, "SMS provider rejected the request. Please retry later.");
                }
            } else {
                var form = new LinkedMultiValueMap<String, String>();
                form.add("From", smsFrom);
                form.add("To", message.recipient());
                form.add("Body", text);
                sms.post()
                        .uri("/2010-04-01/Accounts/{sid}/Messages.json", twilioSid)
                        .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                        .body(form)
                        .retrieve()
                        .toBodilessEntity();
            }
        } catch (RestClientException exception) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE, "Unable to send the code. Please try again later.");
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record TwoFactorResponse(@JsonProperty("Status") String status) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record MessageCentralResponse(int responseCode, MessageCentralData data) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record MessageCentralData(String verificationId, String verificationStatus) {}
}
