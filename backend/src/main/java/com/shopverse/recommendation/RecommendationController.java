package com.shopverse.recommendation;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;

@RestController
public class RecommendationController {
    private final RecommendationService recommendations;

    public RecommendationController(RecommendationService recommendations) {
        this.recommendations = recommendations;
    }

    @GetMapping("/api/recommendations")
    public ResponseEntity<RecommendationService.Recommendations> list(Principal principal) {
        String email = principal == null ? null : principal.getName();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(recommendations.recommend(email));
    }

    @PostMapping("/api/product-interactions")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void record(Principal principal, @Valid @RequestBody InteractionRequest request) {
        recommendations.recordInteraction(principal.getName(), request.productId(), request.type());
    }

    public record InteractionRequest(@NotNull @Positive Long productId, @NotNull ProductInteraction.Type type) {}
}
