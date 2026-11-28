package com.shopverse.user.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

@Component
public class OtpDelivery {
    public enum Channel { EMAIL, SMS }
    public record Message(Channel channel, String recipient, String code) {
        @Override
        public String toString() { return "ShopVerse OTP message (" + channel + ")"; }
    }
    private static final Logger log = LoggerFactory.getLogger(OtpDelivery.class);

    private final String resendFrom;
    private final String smsFrom;
    private final String twilioSid;
    private final boolean emailAvailable;
    private final boolean smsAvailable;
    private final boolean demoMode;
    private final RestClient email;
    private final RestClient sms;
    private final ThreadPoolExecutor executor = new ThreadPoolExecutor(1, 2, 60, TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(32), Thread.ofVirtual().name("shopverse-otp-", 0).factory());

    public OtpDelivery(@Value("${SHOPVERSE_RESEND_API_KEY:}") String resendKey,
            @Value("${SHOPVERSE_OTP_EMAIL_FROM:}") String resendFrom,
            @Value("${SHOPVERSE_TWILIO_ACCOUNT_SID:}") String twilioSid,
            @Value("${SHOPVERSE_TWILIO_AUTH_TOKEN:}") String twilioToken,
            @Value("${SHOPVERSE_TWILIO_SMS_FROM:}") String smsFrom,
            @Value("${SHOPVERSE_OTP_DEMO:false}") boolean demoMode,
            @Value("${server.address:}") String serverAddress, Environment environment) {
        if (demoMode && (!environment.acceptsProfiles(Profiles.of("dev & !prod & !production"))
                || !("127.0.0.1".equals(serverAddress) || "::1".equals(serverAddress)))) {
            throw new IllegalStateException("OTP demo mode requires the dev profile and a loopback server address.");
        }
        this.demoMode = demoMode;
        this.resendFrom = resendFrom;
        this.smsFrom = smsFrom;
        this.twilioSid = twilioSid;
        emailAvailable = !resendKey.isBlank() && !resendFrom.isBlank();
        smsAvailable = !twilioSid.isBlank() && !twilioToken.isBlank() && !smsFrom.isBlank();
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5)).build());
        factory.setReadTimeout(Duration.ofSeconds(8));
        email = RestClient.builder().baseUrl("https://api.resend.com").requestFactory(factory)
            .defaultHeaders(headers -> { if (emailAvailable) headers.setBearerAuth(resendKey); }).build();
        sms = RestClient.builder().baseUrl("https://api.twilio.com").requestFactory(factory)
            .defaultHeaders(headers -> { if (smsAvailable) headers.setBasicAuth(twilioSid, twilioToken); }).build();
    }

    public boolean available(Channel channel) {
        return demoMode || (channel == Channel.EMAIL ? emailAvailable : smsAvailable);
    }

    public boolean isDemoMode() {
        return demoMode;
    }

    @TransactionalEventListener
    public void deliverAfterCommit(Message message) {
        try {
            executor.execute(() -> deliver(message));
        } catch (RejectedExecutionException exception) {
            log.warn("OTP delivery queue is full or unavailable");
        }
    }

    @jakarta.annotation.PreDestroy
    void stop() {
        executor.shutdownNow();
    }

    private void deliver(Message message) {
        String text = "Your ShopVerse verification code is " + message.code()
            + ". It expires in 10 minutes. If you did not request this code, ignore this message.";
        try {
            if (message.channel() == Channel.EMAIL) {
                email.post().uri("/emails").contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("from", resendFrom, "to", List.of(message.recipient()),
                        "subject", "ShopVerse verification code", "text", text))
                    .retrieve().toBodilessEntity();
            } else {
                var form = new LinkedMultiValueMap<String, String>();
                form.add("From", smsFrom);
                form.add("To", message.recipient());
                form.add("Body", text);
                sms.post().uri("/2010-04-01/Accounts/{sid}/Messages.json", twilioSid)
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED).body(form)
                    .retrieve().toBodilessEntity();
            }
        } catch (RestClientException exception) {
            log.warn("ShopVerse OTP delivery failed on channel {}", message.channel());
        }
    }
}
