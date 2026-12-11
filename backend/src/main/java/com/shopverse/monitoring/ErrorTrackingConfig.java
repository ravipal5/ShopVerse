package com.shopverse.monitoring;

import io.sentry.SentryOptions;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.ErrorResponse;

@Configuration(proxyBeanMethods = false)
class ErrorTrackingConfig {
    @Bean
    SentryOptions.BeforeSendCallback sanitizeErrorEvent() {
        return (event, hint) -> {
            var error = event.getThrowable();
            if (error instanceof ErrorResponse response && response.getStatusCode().is4xxClientError()
                || error instanceof AuthenticationException || error instanceof AccessDeniedException) {
                return null;
            }

            event.setRequest(null);
            event.setUser(null);
            event.setBreadcrumbs(null);
            event.setExtras(null);
            event.setTransaction(null);
            event.setServerName(null);
            event.setMessage(null);
            event.setTag("component", "backend");
            var exceptions = event.getExceptions();
            if (exceptions != null) {
                exceptions.forEach(exception -> exception.setValue(null));
            }
            return event;
        };
    }
}
