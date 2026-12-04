package com.shopverse.recommendation;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AssistantController {
    private final GeminiAssistant assistant;

    AssistantController(GeminiAssistant assistant) {
        this.assistant = assistant;
    }

    @PostMapping("/api/assistant/interpret")
    ResponseEntity<GeminiAssistant.Interpretation> interpret(@RequestBody Message request) {
        return assistant.interpret(request.message(), request.onProductPage())
            .map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    record Message(String message, boolean onProductPage) {}

    @PostMapping("/api/assistant/product-answer")
    ResponseEntity<GeminiAssistant.ProductAnswer> answer(@RequestBody ProductQuestion request) {
        return assistant.answer(request.question(), request.evidence(), request.lookUpOnWeb())
            .map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    record ProductQuestion(String question, String evidence, boolean lookUpOnWeb) {}
}
